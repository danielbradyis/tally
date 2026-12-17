/* Tally session tester: power by simulation (plan step 6, 11 November 2026; Statistics policy section 3).
   Power is the share of simulated studies in which Tally's chosen analysis gives p below 0.05 at the smallest
   difference that matters. Every simulated study comes from dummy.js (the generator of the dataset) and goes through
   analyse.js (the test choice.js picked), so it is the same code path as the results in file 2. It is planned from
   the numbers and the design only, never from the dataset's own result (no post hoc power).
   Given: the main figure, a run with no effect (the false-alarm rate), a low and a high spread (0.75 and 1.5 times),
   a low and a high share between holders, a low and a high link between two readings of one, sex and the blocks
   that are allowed for mattering not at all and twice as much (C32), a curve over seven
   effect sizes, and the smallest difference found in 80 of 100 studies. The seed, the generator, the number of
   simulated studies and the Monte Carlo standard error are part of the result.
   The page stays responsive: job() works in short slices (no background workers: the script lock forbids them).
   1,000 simulated studies per figure, unless the chosen test is slow at this size (exact rank tests, large tables):
   the first few studies are timed, and the number is cut, to no fewer than 100, aiming at about 20 seconds; the
   timing is a forecast, so a slow case can take up to about 40 seconds (27 to 40 s seen on large studies). Still too slow, the ranges are left out; slower again, no power statement is made and the file says why.
   Checked against statsmodels, SciPy's noncentral t and an independent NumPy simulation in test/power.test.mjs.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const S = G.Stats, D = G.TrialDummy, A = G.TrialAnalyse;
  const ALPHA = 0.05, TARGET = 0.8;
  const CURVE = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2], EXTEND = [3, 4, 6, 8];
  const SD_RANGE = [0.75, 1.5];   // Statistics policy 3.2: used when nothing better exists
  const MAX_SIMS = 1000, MIN_SIMS = 100, BUDGET_MS = 20000;
  // murmur3's 32-bit finaliser: spreads neighbouring whole numbers over all 32 bits.
  function fmix32(h) { h >>>= 0; h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
  // The seed of made-up study i (from 0): the same for every figure, so figures differ only by the assumption changed.
  const seedOf = (base, i) => fmix32((base + Math.imul(i + 1, 0x9e3779b9)) >>> 0);
  // The base seed of the power runs, from the dataset's seed, so that no made-up study is the dataset itself.
  const baseSeed = seed => fmix32((seed ^ 0x504f5752) >>> 0);
  // The p value of the main question in analyse.js's result: the line "p", or the side's p in a two-way table.
  function pOf(a) {
    if (!a || !a.ok) return NaN;
    for (const [label, v] of a.lines) { if (label === 'p' || label === 'p (exact, two-sided)') return v; if (label === 'side: F, df, p') return v[2]; }
    return NaN;
  }
  /* Job M, audit 13 (two independent subagents agreed, pipeline/tally-v1/QUESTIONS.md): a result in the other
     direction is not power. With two sides, a simulated study counts as found only when its estimate has the sign of
     the effect put in, so the stated power is that of a one-sided test at 0.025 (Statistics policy 4.5). The run with
     no effect still counts both directions: that is the false-alarm rate of the two-sided test that is run. The sign
     is read from the test's own estimate where it gives one, else from the simulated data (means, shares, times). */
  const EST = [/^adjusted difference/, /^difference in means/, /^mean difference/, /^difference, .* averaged over/, /^difference( of logs)?, .* allowing for the period/];
  function signOf(a, d, sides) {
    // job J: Mainland-Gart, the sign of ad - bc in its table of changed answers (orders by first or second time)
    const mg = a.lines.find(([l]) => /^changed answers/.test(l)); if (mg && Array.isArray(mg[1])) { const [[p, q], [r2, s2]] = mg[1]; return Math.sign(p * s2 - q * r2); }
    for (const [label, v] of a.lines) if (EST.some(r => r.test(label)) && typeof v === 'number') return Math.sign(v);
    // job N: a ratio (the CMH common odds ratio, the count model's rate ratio) points the way of the question above 1
    for (const [label, v] of a.lines) if (/^(common odds ratio|rate ratio)/.test(label) && v > 0) return Math.sign(Math.log(v));
    const c = n => d.columns.indexOf(n), si = c('side');
    const val = r => { const v = c('value') >= 0 ? r[c('value')] : c('end') >= 0 ? r[c('end')] : c('time') >= 0 ? r[c('time')] : null; return v === 'yes' ? 1 : v === 'no' ? 0 : typeof v === 'number' ? v : NaN; };
    if (si < 0) { const x = c(sides[1]), y = c(sides[0]); if (x < 0 || y < 0) return NaN; const f = v => v === 'yes' ? 1 : v === 'no' ? 0 : v; return Math.sign(d.rows.reduce((t, r) => t + f(r[x]) - f(r[y]), 0)); }
    const m = s => { const v = d.rows.filter(r => r[si] === s).map(val).filter(Number.isFinite); return v.reduce((t, x) => t + x, 0) / v.length; };
    return Math.sign(m(sides[1]) - m(sides[0]));
  }
  const dirOf = (spec, sides) => sides.length === 2 && spec.kind !== 'category' ? Math.sign((spec.effects || [])[1] || 0) : 0;
  /* What one made-up study found. p: the p value that decides the main question (with follow-up comparisons, the
     smallest Holm- or Games-Howell-adjusted p, so a hit means at least one comparison found; with several main results,
     the family's p). keys: further findings counted separately (each comparison c0, c1, ...; any; all; first). */
  function judge(a) {
    if (!a || !a.ok) return { p: NaN, keys: {} };
    // several results first (their family decides); the follow-up keys are added when the main result has them
    const fk = {};
    if (a.follow) { fk.any = a.follow.minAdj < ALPHA; fk.all = a.follow.comps.every(c => c.adj < ALPHA); a.follow.comps.forEach((c, i) => { fk['c' + i] = c.adj < ALPHA; }); }
    if (a.family) return { p: a.family.decision, keys: Object.assign({ first: a.family.pFirst < ALPHA, any: a.family.anyBelow, all: a.family.allBelow, bonf: a.family.ps[0] < ALPHA / a.family.size, firstRaw: a.family.ps[0] < ALPHA }, fk) };
    if (a.follow) return { p: a.follow.minAdj, keys: fk };
    return { p: pOf(a), keys: {} };
  }
  // One made-up study: the generator of the dataset, then the chosen test (or the family of several results).
  // Build job F (12 November 2026): with spec.conduct (conduct.js), the planned losses are taken out of each made-up
  // study and a planned early look is applied; the result then says whether the rule found the difference
  // ({ p: 0 } or { p: 1 }), whether it stopped at the look, and whether 0.05 at each look would have found it. Not with
  // several main results (engine.js sets no conduct for them).
  function study(spec, sides, choice, f2, seed) {
    try {
      const sp = Object.assign({}, spec, { seed });
      if (choice && choice.family) return judge(A.runSeveral(D.makeSeveral(sp), sides, choice.family, f2));
      // job M: one result, two sides: a p value from an estimate the other way is not a finding (counted as p = 1)
      const dir = dirOf(spec, sides), keep = (a, d) => { if (!dir || a.follow) return true; const sg = signOf(a, d, sides); return !Number.isFinite(sg) || sg === dir; };   // job J: a direction that cannot be read is not counted as the wrong way
      // job F: losses taken out and a planned look applied (conduct.js), with job M's direction rule at the look and the end
      if (G.TrialConduct && spec.conduct) return Object.assign({ keys: {} }, G.TrialConduct.outcome(D.make(sp), sp, sides, choice, f2, pOf, keep));
      const d = D.make(sp), a = A.run(d, sides, choice, f2), j = judge(a);
      if (dir && j.p < ALPHA && !keep(a, d)) j.p = 1;
      return j;
    } catch (e) { return { p: NaN, keys: {} }; }
  }
  const once = (spec, sides, choice, f2, seed) => study(spec, sides, choice, f2, seed).p;
  const trial = study;
  // The share of n made-up studies with p below 0.05, for one set of assumptions (used by the checks).
  function share(spec, sides, choice, f2, n, base) {
    let hits = 0, failed = 0;
    for (let i = 0; i < n; i++) { const pv = once(spec, sides, choice, f2, seedOf(base, i)); if (!(pv >= 0)) failed++; else if (pv < ALPHA) hits++; }
    return { power: hits / n, se: Math.sqrt(hits / n * (1 - hits / n) / n), failed, n };
  }
  const rowsOf = spec => spec.cross ? spec.sizes[0] : spec.holders ? spec.holders.reduce((a, b) => a + b, 0) * spec.per : spec.sizes.reduce((a, b) => a + b, 0);
  // C32: the share of the variation that sex and the blocks account for in the generator, and the spec with every
  // such share multiplied by m (never more than 0.8 in all).
  // job L: covariates recorded as a number count as well
  const fxShare = spec => spec.cross ? 0 : (spec.sexes ? Math.max(0, spec.sexShare || 0) : 0) + (spec.blocks || []).reduce((a, b) => a + Math.max(0, b.share || 0), 0) + (spec.covariates || []).reduce((a, c) => a + Math.max(0, c.share || 0), 0);
  const withFx = (spec, m) => { const t = fxShare(spec), f = t > 0 ? Math.min(m, 0.8 / t) : 0; return Object.assign({}, spec, { sexShare: (spec.sexShare || 0) * f, blocks: (spec.blocks || []).map(b => Object.assign({}, b, { share: (b.share || 0) * f })), covariates: (spec.covariates || []).map(c => Object.assign({}, c, { share: (c.share || 0) * f })) }); };
  // every result's effect times m (several results: each one's own, so the standardised effect stays the same)
  const withEffect = (spec, m) => Object.assign({}, spec, { effects: spec.effects.map(e => e * m) }, spec.outcomes ? { outcomes: spec.outcomes.map(o => Object.assign({}, o, { effects: o.effects.map(e => e * m) })) } : {});
  const withSd = (spec, f) => Object.assign({}, spec, { sd: spec.sd * f }, spec.outcomes ? { outcomes: spec.outcomes.map(o => (o.sd ? Object.assign({}, o, { sd: o.sd * f }) : o)) } : {});
  // The least favourable case for "all must change" (Berger 1982): the first main result has no effect and every other
  // main result an effect so large it is always found (6 SDs, or a share of 95 out of 100). Its false-alarm rate is
  // the largest the intersection-union test can have, and must stay at or below 5%.
  const lfc = spec => Object.assign({}, spec, { effects: spec.effects.map(() => 0), outcomes: spec.outcomes.map((o, j) => (j === 0 || o.role === 'secondary' ? Object.assign({}, o, { effects: o.effects.map(() => 0) })
    : Object.assign({}, o, { effects: o.effects.map((e, i) => (i ? (o.kind === 'yesno' ? 95 - o.typical : o.kind === 'time' ? 20 * (o.typical || 1) : (e < 0 ? -6 : 6) * (o.sd || 1)) : 0)) }))) });
  // The comparisons the follow-up family makes, in the order analyse.js makes them, and those with a planned difference.
  const plannedComps = (spec, follow) => { const k = spec.effects.length, out = []; let n = 0; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (follow === 'pairs' || i === 0) { if (spec.effects[j] !== spec.effects[i]) out.push('c' + n); n++; } return out; };
  const R_RANGE = [0, 0.8];   // the correlation between main results tried (both reviewers, 11 November 2026)
  /* Job 2c (12 November 2026; Drobniak and others 2024): one sex more variable. The spread of each sex, in times the
     stated spread, when the more variable one has ratio r times the other's: either the average of the two variances
     is held at the stated spread (hold), or the less variable sex keeps the stated spread and the other is raised. */
  function sexSdOf(r, hold, more) {
    const lo = hold ? Math.sqrt(2 / (1 + r * r)) : 1, o = { female: lo, male: lo };
    o[more === 'male' ? 'male' : 'female'] = r * lo; return o;
  }
  // The option's figures (agreed set, pipeline/tally-v1/QUESTIONS.md): both sexes alike; the average held at 1.44 (and
  // at 1.73, which is the dataset itself, so the main figure); the more variable sex raised at 1.44 and 1.73.
  const SEX_SD = [{ ratio: 1, hold: true }, { ratio: 1.44, hold: true }, { ratio: 1.44, hold: false }, { ratio: 1.73, hold: false }];

  /* o: { spec (as given to dummy.js), sides, choice, f2, illustrative, analysisOk, icc: [low, high] or null,
     rho: [low, high] or null, sims (optional: a fixed number, for the checks), budgetMs and now (optional: the time
     allowed and the clock, for the checks) }.
     Returns { ok: false, why } when no power statement is made, or the plan: { ok: true, points, sims, ... }. */
  function plan(o) {
    const spec0 = o.spec, ch = o.choice || {};
    if (o.illustrative) return { ok: false, why: 'No power statement: the numbers are illustrative, not the trialist\'s own.' };
    // engine wiring 2: a test only the statistics engine computes has no power figure here (a refit of the model on
    // every made-up study is not built in the tester), said so rather than given as zero
    if (ch.id && (G.TrialAnalyse.ENGINE_ONLY || []).includes(ch.id)) return { ok: false, why: `No power statement: ${ch.name || ch.id} is computed by the statistics engine only, and the tester does not simulate its power.` };
    // Tied to one side (choice.js, describe): no power for the study as planned, since no test is given. The better
    // set-ups (o.better: [{ key, title, spec, sides, choice, f2 }]) get one figure each, by the same generator and
    // analysis: the power at the smallest difference that would matter.
    if (ch.describe) {
      const why = 'No power statement for the study as planned: Tally gives no test for it, so there is no analysis whose power could be stated.';
      const pts = (o.better || []).filter(b => b.choice && b.choice.id && b.spec && (b.spec.effects || []).some(e => e) && b.spec.kind !== 'category').map(b => ({ key: 'better', tag: b.key, title: b.title, mult: 1, spec: b.spec, sides: b.sides || o.sides, choice: b.choice, f2: b.f2 || o.f2 }));
      if (!pts.length || !spec0) return { ok: false, why };
      return { ok: false, why, points: pts, sims: o.sims || 0, budgetMs: o.budgetMs || BUDGET_MS, now: o.now || Date.now, base: baseSeed(spec0.seed), sides: o.sides, choice: ch, f2: o.f2, spec: spec0, smallest: spec0.effects.reduce((a, e) => Math.abs(e) > Math.abs(a) ? e : a, 0) };
    }
    // Audit items 2 and 3: further figures for an answer that was not given (o.alts: [{ key, title, spec, choice }]);
    // o.noMain: why the study as planned gets no figure (the pool size not decided), the alts being all there is.
    const altPts = (o.alts || []).filter(b => b.choice && b.choice.id && b.spec && (b.spec.effects || []).some(e => e) && b.spec.kind !== 'category').map(b => ({ key: 'alt', tag: b.key, title: b.title, mult: 1, spec: b.spec, sides: b.sides || o.sides, choice: b.choice, f2: b.f2 || o.f2 }));
    if (o.noMain && !o.illustrative) {
      if (!altPts.length || !spec0) return { ok: false, why: o.noMain };
      return { ok: false, why: o.noMain, points: altPts, sims: o.sims || 0, budgetMs: o.budgetMs || BUDGET_MS, now: o.now || Date.now, base: baseSeed(spec0.seed), sides: o.sides, choice: ch, f2: o.f2, spec: spec0, smallest: spec0.effects.reduce((a, e) => Math.abs(e) > Math.abs(a) ? e : a, 0) };
    }
    if (!ch.id || !o.analysisOk) return { ok: false, why: 'No power statement: Tally ran no test on the dataset, so there is no analysis to simulate.' };
    if (!spec0 || o.sides.length < 2) return { ok: false, why: 'No power statement: the study has one side, so no difference between sides is tested.' };
    const smallest = spec0.effects.reduce((a, e) => Math.abs(e) > Math.abs(a) ? e : a, 0);
    if (!smallest || spec0.kind === 'category') return { ok: false, why: 'No power statement: this kind of result has no smallest difference that would matter in the tester, so the policy\'s method has nothing to aim at.' };
    const hasSd = ['number', 'count', 'score'].includes(spec0.kind);
    // Job M, audit 17 (D3): with an n behind the spread, every figure is planned at the upper 80% limit (sp.lead),
    // the power at the spread itself is given beside it, and nothing below it; otherwise the spread leads, with 0.75
    // and 1.5 times. The made-up dataset itself keeps the spread as given.
    // job J: the plan is applied as a factor on the stated spread, so on the log scale (or for a rate) the SD of the
    // analysis scale is scaled by the same factor; on the raw scale this is exactly lead / sd as before
    const sp = hasSd && o.sdPlan && o.sdPlan.lead > 0 ? o.sdPlan : null, spFac = sp ? sp.lead / (sp.centre || sp.lead) : 1, spec = sp ? withSd(spec0, spFac) : spec0;
    const rows = rowsOf(spec);
    const points = [{ key: 'main', mult: 1, spec }, { key: 'null', mult: 0, spec: withEffect(spec, 0) }];
    const fam = ch.family ? ch.family.rule : null, follow = ch.follow && o.sides.length > 2 ? ch.follow : null;
    let mainKeys = null;
    if (fam) { mainKeys = [fam === 'all' ? 'all' : 'bonf']; if (fam === 'all') points.push({ key: 'lfc', spec: lfc(spec) }); R_RANGE.forEach((r, i) => points.push({ key: i ? 'rhi' : 'rlo', r, spec: Object.assign({}, spec, { rOut: r }) })); }
    if (follow) { mainKeys = plannedComps(spec, follow); if (!mainKeys.length) mainKeys = null; }
    if (sp && sp.centre) { points.push({ key: 'sdcentre', sd: sp.centre, spec: withSd(spec, 1 / spFac) }); if (sp.alt) points.push({ key: 'sdalt', sd: sp.alt, spec: withSd(spec, sp.alt / sp.lead) }); }
    else if (hasSd) SD_RANGE.forEach((f, i) => points.push({ key: i ? 'sdhi' : 'sdlo', sd: spec.sd * f, spec: withSd(spec, f) }));
    if (spec.holders && o.icc) o.icc.forEach((v, i) => points.push({ key: i ? 'icchi' : 'icclo', icc: v, spec: Object.assign({}, spec, { icc: v }) }));
    if ((spec.cross || spec.start) && o.rho) o.rho.forEach((v, i) => points.push({ key: i ? 'rhohi' : 'rholo', rho: v, spec: Object.assign({}, spec, { rho: v }) }));
    // Job J (both reviewers): the defaults with no measured source are tried low and high. Repeats: the technical
    // share 0.05 and 0.5. Rates: the subject's own rate 0.1 and 0.5 of the spread at the last reading (the level stays
    // 0.5, the rest takes what is left). A crossover: a period effect of half an SD (not before and after, nor matched pairs: spec.noPeriod, B3).
    if (spec.reps && spec.reps.n > 1) [0.05, 0.5].forEach((v, i) => points.push({ key: i ? 'techhi' : 'techlo', tech: v, spec: Object.assign({}, spec, { reps: Object.assign({}, spec.reps, { tech: v }) }) }));
    if (spec.slope) [0.1, 0.5].forEach((v, i) => points.push({ key: i ? 'slopehi' : 'slopelo', share: v, spec: Object.assign({}, spec, { slope: Object.assign({}, spec.slope, { shares: { int: 0.5, slope: v, res: 0.5 - v } }) }) }));
    if (spec.cross && !spec.noPeriod && ['number', 'count', 'score', 'yesno'].includes(spec.kind)) points.push({ key: 'period', period: 0.5, spec: Object.assign({}, spec, { period: 0.5 }) });
    if (fxShare(spec) > 0) [0, 2].forEach((m, i) => { const sp = withFx(spec, m); points.push({ key: i ? 'fxhi' : 'fxlo', fx: fxShare(sp), spec: sp }); });
    if (o.sexMore && spec.sexSd) {
      SEX_SD.forEach(x => points.push({ key: 'sexsd', ratio: x.ratio, hold: x.hold, spec: Object.assign({}, spec, { sexSd: sexSdOf(x.ratio, x.hold, o.sexMore) }) }));
      // the two-way model's usual pooled spread, with nothing having an effect: why it is replaced (job 2c)
      // the pooled null: the flag off on the choice and on every result of a family (job X)
      const pooled = c => Object.assign({}, c, { sexSpread: false }, c.family ? { family: Object.assign({}, c.family, { items: c.family.items.map(it => it.choice ? Object.assign({}, it, { choice: Object.assign({}, it.choice, { sexSpread: false }) }) : it) }) } : {});
      if (ch.sexSpread) points.push({ key: 'sexnull', choice: pooled(ch), spec: withEffect(spec, 0) });
    }
    altPts.forEach(p => points.push(p));
    // conduct.js: the power with none lost, or with one lost on each side (number not known), and without the look
    const cd = spec.conduct;
    if (cd && cd.lost) points.push({ key: 'nolost', spec: Object.assign({}, spec, { conduct: Object.assign({}, cd, { lost: null }) }) });
    if (cd && cd.oneEach) points.push({ key: 'oneeach', spec: Object.assign({}, spec, { conduct: Object.assign({}, cd, { lost: o.sides.map(() => 1) }) }) });
    if (cd && cd.look) { points.push({ key: 'fixed', spec: Object.assign({}, spec, { conduct: Object.assign({}, cd, { look: null }) }) }); points.push({ key: 'naivenull', spec: withEffect(spec, 0) }); }
    CURVE.filter(m => m !== 1).forEach(m => points.push({ key: 'curve', mult: m, spec: withEffect(spec, m) }));
    // D8: "could I use fewer", judged at the high end of the spreads (the upper limit, else 1.5 times); D9: the
    // smallest number with the sexes split in proportion to their spreads (only for the two-way analysis with a
    // spread for each sex, no holders, two sides).
    // not with follow-up comparisons or several main results: their power is a family's, not one number a side
    const fewer = o.fewer && !fam && !follow ? { spec: sp && sp.centre ? spec : hasSd ? Object.assign({}, spec, { sd: 1.5 * spec.sd }) : spec, centre: sp && sp.centre ? withSd(spec, 1 / spFac) : hasSd ? spec : null } : null;
    const neyman = o.sexMore && spec.sexSd && ch.sexSpread && !spec.holders && !spec.cross && o.sides.length === 2 ? true : null;
    return { ok: true, points, mainKeys, family: fam, follow, sims: o.sims || 0, budgetMs: o.budgetMs || BUDGET_MS, now: o.now || Date.now, rows, smallest, base: baseSeed(spec.seed), sides: o.sides, choice: ch, f2: o.f2, spec, sdPlan: sp, fewer, neyman, sexMore: o.sexMore && spec.sexSd ? o.sexMore : null };
  }
  // One figure's worth of work is done in pieces: run(point, from, until-time).
  function job(pl) {
    if (!pl.ok && !(pl.points || []).length) return { step: () => true, progress: () => 1, result: () => ({ ok: false, why: pl.why }) };
    let pts = pl.points.map(p => Object.assign({ hits: 0, failed: 0, done: 0, k: {}, stops: 0 }, p));
    const ext = EXTEND.slice();
    let at = 0, finished = false, sims = pl.sims, spent = 0, trimmed = false, gaveUp = null;
    // From the time of the first studies: how many per figure fit the time allowed (see the top of this file).
    let perCost = 0, studies = 0;
    const decide = per => {
      perCost = per;
      const cost = n => per * n * (pts.length + 1);
      if (cost(MAX_SIMS) <= pl.budgetMs) { sims = MAX_SIMS; return; }
      sims = Math.max(MIN_SIMS, 50 * Math.floor(pl.budgetMs / cost(1) / 50));
      if (sims > MIN_SIMS || cost(MIN_SIMS) <= 2 * pl.budgetMs) return;
      pts = pts.filter(p => ['main', 'null', 'curve', 'better', 'lfc', 'rlo', 'rhi', 'naivenull', 'alt'].includes(p.key)); trimmed = true;
      if (cost(MIN_SIMS) > 6 * pl.budgetMs) { gaveUp = `No power statement: the chosen test takes too long to simulate in the page for a study of this size (about ${Math.round(per)} thousandths of a second per simulated study), so the time limit was reached before a usable number of studies.`; finished = true; }
    };
    // per figure: the deciding figures of the searches (D8, D9) use ten times the runs of the others
    const tgt = p => p.big ? 10 * sims : sims;
    // D8 and D9: one search at a time, one number per side (m) per figure, the same seeds for every m.
    const perSide = sp => sp.cross ? sp.sizes[0] : sp.holders ? Math.min(...sp.holders) : Math.min(...sp.sizes);
    const atM = (sp, m) => sp.cross ? Object.assign({}, sp, { sizes: [m] }) : sp.holders ? Object.assign({}, sp, { holders: sp.holders.map(() => m) }) : Object.assign({}, sp, { sizes: sp.sizes.map(() => m) });
    // Neyman: within each side, the sexes in proportion to their spreads, at least 3 a cell (agreed, QUESTIONS.md)
    const neyN = (sp, m) => { const f = sp.sexSd.female / (sp.sexSd.female + sp.sexSd.male); let nf = Math.round(m * f); nf = Math.min(m - 3, Math.max(3, nf)); return [nf, m - nf]; };
    const atNey = (sp, m) => Object.assign({}, sp, { sizes: sp.sizes.map(() => m), sexN: neyN(sp, m) });
    const MAX_PROBES = 15, searches = [];
    if (pl.ok && pl.fewer) searches.push({ key: 'fewer', make: m => atM(pl.fewer.spec, m), centre: pl.fewer.centre, start: startOf(pl.fewer.spec), cur: perSide(pl.spec), lo: pl.spec.cross ? 3 : 2, hi: perSide(pl.spec), probes: new Map() });
    if (pl.ok && pl.neyman && pl.spec.sizes[0] >= 6) searches.push({ key: 'neyman', make: m => atNey(pl.spec, m), start: perSide(pl.spec), cur: perSide(pl.spec), lo: 6, hi: Math.max(perSide(pl.spec), Math.min(1000, 4 * perSide(pl.spec))), probes: new Map() });
    let search = 0, probing = null;
    /* The next number to try. First a start (D8: the normal-approximation formula at the high-end spread; D9: the
       present number); then steps that double while the answer stays on the same side of 80%, then halves. The same
       seeds for every number make the power rise with the number almost always. Ends with the smallest number that
       reaches 80% and the one below it, both simulated; none reaching 80% up to the limit gives no number. */
    function nextProbe(sr) {
      const P = sr.probes, ok = m => P.get(m) >= TARGET, clamp = m => Math.min(sr.hi, Math.max(sr.lo, m));
      if (P.size >= MAX_PROBES) return null;
      if (!P.size) return clamp(sr.start);
      const tried = [...P.keys()], pass = tried.filter(ok);
      if (!pass.length) { const top = Math.max(...tried); if (top >= sr.hi) return null; sr.g = (sr.g || 0) + 1; return clamp(top + (1 << (sr.g - 1))); }
      const best = Math.min(...pass), below = tried.filter(m => m < best && !ok(m));
      if (!below.length) { if (best <= sr.lo) return null; sr.d = (sr.d || 0) + 1; return clamp(best - (1 << (sr.d - 1))); }
      const low = Math.max(...below);
      return best - low <= 1 ? null : Math.floor((best + low) / 2);
    }
    // D8's start: the normal approximation, n = 2 (z 0.975 + z 0.80)^2 (SD / difference)^2 + 1 a side (paired: one set,
    // + 2), with the spread of what the test compares (holder means, differences, the end allowing for the start)
    function startOf(sp) {
      if (!(sp.sd > 0) || !['number', 'count', 'score'].includes(sp.kind)) return perSide(sp);
      const z = S.normInv(0.975) + S.normInv(0.8), icc = sp.holders ? Math.min(0.9, Math.max(0, sp.icc || 0)) : 0, rho = Math.min(0.95, Math.max(0, sp.rho || 0));
      const vs = sp.holders ? icc + (1 - icc) / sp.per : 1, cv = sp.holders ? icc + rho * (1 - icc) / sp.per : rho;
      const sde = sp.sd * (sp.cross ? Math.sqrt(2 * (1 - rho)) : sp.start ? Math.sqrt(vs - cv * cv / vs) : Math.sqrt(vs));
      const d = Math.abs(pl.smallest); if (!(d > 0)) return perSide(sp);
      return Math.ceil((sp.cross ? 1 : 2) * (z * sde / d) ** 2 + (sp.cross ? 2 : 1));
    }
    // the searches cost up to about 10 x 8 figures: left out (and said) when the test is slow or the runs were cut
    let searchSkipped = null;
    const slowSearch = () => { if (!searches.length || search > 0 || probing) return false; const per = studies ? spent / studies : perCost; if (sims < MAX_SIMS || per * 10 * sims * 8 > 2 * pl.budgetMs) { searchSkipped = 'the test is too slow at this size to run the search in the page'; search = searches.length; return true; } return false; };
    function searchMore() {
      // a search is stopped once the power work in total runs past three times the time allowed, and the file says so (review, job M)
      if (searches.length && search < searches.length && !pl.sims && spent > 3 * pl.budgetMs) { searchSkipped = 'the power work as a whole ran past three times the time allowed in the page, so the search was stopped'; searches.forEach(sr => { sr.probes.clear(); }); search = searches.length; probing = null; return false; }
      while (search < searches.length) {
        const sr = searches[search];
        if (probing) { if (probing.centre) sr.centrePower = probing.hits / tgt(probing); else sr.probes.set(probing.m, probing.hits / tgt(probing)); probing = null; }
        const m = sr.centrePower == null ? nextProbe(sr) : null;
        // D8: at the number found, the power at the spread itself as well ("if the earlier spread is exactly right")
        if (m == null && sr.centre && sr.centrePower == null) {
          const pass = [...sr.probes.keys()].filter(x => sr.probes.get(x) >= TARGET);
          if (pass.length) { const n = Math.min(...pass); probing = { key: 'probe', m: n, centre: true, big: true, spec: atM(sr.centre, n), hits: 0, failed: 0, done: 0, k: {} }; pts.push(probing); return true; }
        }
        if (m != null) { probing = { key: 'probe', m, big: true, spec: sr.make(m), hits: 0, failed: 0, done: 0, k: {} }; pts.push(probing); return true; }
        search++;
      }
      return false;
    }
    const one = (p, i) => {
      const o = study(p.spec, p.sides || pl.sides, p.choice || pl.choice, p.f2 || pl.f2, seedOf(pl.base, i)), pv = p.key === 'naivenull' ? (o.naive == null ? NaN : o.naive ? 0 : 1) : o.p;
      if (o.stopped) p.stops++;
      if (!(pv >= 0)) p.failed++; else { if (pv < ALPHA) p.hits++; for (const [key, v] of Object.entries(o.keys)) if (v) p.k[key] = (p.k[key] || 0) + 1; }
      p.done++; studies++;
    };
    // the main figure: with follow-up comparisons (or several main results) the planned figure named by pl.mainKeys,
    // the lowest of them; the null run always counts any false alarm in the family (the p that decides)
    const shareOf = p => (pl.mainKeys && p.key !== 'null' ? Math.min(...pl.mainKeys.map(key => (p.k[key] || 0))) : p.hits) / tgt(p);
    // After the planned figures: if 80% is not reached by twice the smallest difference, the curve goes further.
    const more = () => {
      if (!pl.ok) return false;
      const top = pts.filter(p => p.key === 'curve' || p.key === 'main').reduce((a, p) => p.mult > a.mult ? p : a);
      if (shareOf(top) >= TARGET || !ext.length) return false;
      const m = ext.shift(); pts.push({ key: 'curve', mult: m, spec: withEffect(pl.spec, m), hits: 0, failed: 0, done: 0, k: {} }); return true;
    };
    function step(ms) {
      const t0 = pl.now();
      while (!finished) {
        if (at >= pts.length) { if (!more() && (trimmed || slowSearch() || !searchMore())) { finished = true; break; } }
        const p = pts[at];
        while (p.done < (sims ? tgt(p) : 200)) {
          one(p, p.done);
          const el = pl.now() - t0;
          if (!sims && ((p.done >= 10 && spent + el >= 30) || p.done >= 200)) { decide((spent + el) / p.done); if (finished) break; if (p.done > sims) { p.done = 0; p.hits = 0; p.failed = 0; p.k = {}; p.stops = 0; } }
          if (ms != null && el >= ms) { spent += el; return false; }
        }
        if (!finished) at++;
      }
      spent += pl.now() - t0;
      return true;
    }
    const progress = () => finished ? 1 : Math.min(0.99, pts.reduce((a, p) => a + p.done, 0) / ((sims || MAX_SIMS) * (pts.length + (ext.length ? 0.5 : 0))));
    // a search's answer: the smallest number per side that reaches 80% (null: none tried did), the present number,
    // every number tried with its power, and the standard error of one of these figures
    function searchOut(key) {
      const sr = searches.find(x => x.key === key); if (!sr || !sr.probes.size) return null;
      const P = sr.probes, pass = [...P.keys()].filter(m => P.get(m) >= TARGET), n = pass.length ? Math.min(...pass) : null;
      const se = p => Math.sqrt(p * (1 - p) / (10 * sims));
      return { n, cur: sr.cur, power: n != null ? P.get(n) : null, below: n != null && P.has(n - 1) ? P.get(n - 1) : null, tried: [...P.entries()].sort((a, b) => a[0] - b[0]), runs: 10 * sims, se: n != null ? se(P.get(n)) : null,
        centrePower: sr.centrePower != null ? sr.centrePower : null, spec: n != null ? sr.make(n) : null, curPower: P.has(sr.cur) ? P.get(sr.cur) : null };
    }
    function result() {
      if (gaveUp) return { ok: false, why: gaveUp };
      const se = p => Math.sqrt(p * (1 - p) / sims), get = k => pts.find(p => p.key === k);
      const fig = p => p ? { power: shareOf(p), se: se(shareOf(p)), failed: p.failed } : null;
      // the better set-ups of a study that gets no test: one figure each
      const alts = pts.filter(p => p.key === 'alt').map(p => Object.assign({ key: p.tag, title: p.title, fault: p.failed === sims ? 'norun' : shareOf(p) === 1 ? 'all' : shareOf(p) === 0 ? 'none' : null }, fig(p)));
      const better = pts.filter(p => p.key === 'better').map(p => Object.assign({ key: p.tag, title: p.title, test: p.choice && p.choice.id, fault: p.failed === sims ? 'norun' : shareOf(p) === 1 ? 'all' : shareOf(p) === 0 ? 'none' : null }, fig(p)));
      if (!pl.ok) return { ok: false, why: pl.why, better, alts, alpha: ALPHA, sims, capped: sims < MAX_SIMS && !pl.sims, limitSeconds: pl.budgetMs / 1000, seed: pl.base, datasetSeed: pl.spec.seed, smallest: pl.smallest, generator: `Tally stats.js rng, ${S.rng(1).version}`,
        seedRule: 'simulated study i (from 0) of every figure uses seed fmix32((seed + (i + 1) x 2654435769) mod 2^32), where fmix32 is the 32-bit finaliser of MurmurHash3', maxSe: 0.5 / Math.sqrt(sims) };
      let main = get('main');
      // all must change: the main figure is the lower of the two correlations tried (illustration only)
      if (pl.family === 'all') { const lo = get('rlo'), hi2 = get('rhi'); main = shareOf(lo) <= shareOf(hi2) ? lo : hi2; }
      const mp = shareOf(main), kShare = (p, key) => (p ? (p.k[key] || 0) / sims : null);
      const keyFig = (p, key) => { const v = kShare(p, key); return v == null ? null : { power: v, se: se(v) }; };
      let follow = null, family = null;
      if (pl.follow) { const m0 = get('main'), n = pl.follow === 'pairs' ? pl.sides.length * (pl.sides.length - 1) / 2 : pl.sides.length - 1;
        follow = { family: pl.follow, planned: pl.mainKeys || [], each: Array.from({ length: n }, (_, i) => ({ key: 'c' + i, power: kShare(m0, 'c' + i) })), any: keyFig(m0, 'any'), all: keyFig(m0, 'all') }; }
      if (pl.family) { const lo = get('rlo'), hi2 = get('rhi'), lower = (key) => { const a = kShare(lo, key), b = kShare(hi2, key); return Math.min(a, b); };
        family = { rule: pl.family, bound: keyFig(get('main'), pl.family === 'all' ? 'firstRaw' : 'bonf'), anyIllustr: { power: lower('any'), se: se(lower('any')) }, allIllustr: { power: lower('all'), se: se(lower('all')) }, rRange: R_RANGE, lfc: pl.family === 'all' ? fig(get('lfc')) : null }; }
      const curve = pts.filter(p => p.key === 'curve' || p.key === 'main').sort((a, b) => a.mult - b.mult).map(p => ({ mult: p.mult, effect: pl.smallest * p.mult, power: shareOf(p) }));
      // The smallest difference found in 80 of 100: where the curve crosses 80%, straight-line on the probit scale.
      const z = p => S.normInv(Math.min(1 - 0.5 / sims, Math.max(0.5 / sims, p)));
      let d80 = { value: null, how: '' };
      const hi = curve.findIndex(c => c.power >= TARGET);
      if (hi === 0) d80 = { value: null, below: curve[0].effect, how: 'below the smallest effect size tried' };
      else if (hi < 0) d80 = { value: null, above: curve[curve.length - 1].effect, how: 'above the largest effect size tried' };
      else { const a = curve[hi - 1], b = curve[hi], za = z(a.power), zb = z(b.power); d80 = { value: a.effect + (b.effect - a.effect) * (zb > za ? (z(TARGET) - za) / (zb - za) : 1), between: [a.effect, b.effect], how: 'where the curve crosses 80%, by a straight line between the two nearest points on the probit scale' }; }
      const range = (lo, hi2, f) => lo && hi2 ? { low: Object.assign({ at: lo[f] }, fig(lo)), high: Object.assign({ at: hi2[f] }, fig(hi2)) } : null;
      return {
        ok: true, alpha: ALPHA, sims, capped: sims < MAX_SIMS && !pl.sims, trimmed, limitSeconds: pl.budgetMs / 1000, rows: pl.rows, seed: pl.base, datasetSeed: pl.spec.seed, generator: `Tally stats.js rng, ${S.rng(1).version}`,
        seedRule: 'simulated study i (from 0) of every figure uses seed fmix32((seed + (i + 1) x 2654435769) mod 2^32), where fmix32 is the 32-bit finaliser of MurmurHash3',
        smallest: pl.smallest, sd: pl.spec.sd, icc: pl.spec.holders ? pl.spec.icc : null, rho: pl.spec.cross || pl.spec.start ? pl.spec.rho : null,
        main: fig(main), fault: main.failed === sims ? 'norun' : mp === 0 ? 'none' : mp === 1 ? 'all' : null, nullRun: fig(get('null')),
        fx: fxShare(pl.spec) || null, fxRange: range(get('fxlo'), get('fxhi'), 'fx'),
        techRange: range(get('techlo'), get('techhi'), 'tech'), slopeRange: range(get('slopelo'), get('slopehi'), 'share'), periodFig: get('period') ? Object.assign({ at: 0.5 }, fig(get('period'))) : null,
        log: !!pl.spec.log, slope: pl.spec.slope ? pl.spec.slope.unit : null,
        sdRange: range(get('sdlo'), get('sdhi'), 'sd'), iccRange: range(get('icclo'), get('icchi'), 'icc'), rhoRange: range(get('rholo'), get('rhohi'), 'rho'),
        sexMore: pl.spec.sexSd ? pl.sexMore : null,
        sexSd: pts.filter(p => p.key === 'sexsd').map(p => Object.assign({ ratio: p.ratio, hold: p.hold }, fig(p))), sexNull: fig(get('sexnull')),
        curve, delta80: d80, alts, maxSe: 0.5 / Math.sqrt(sims), failed: pts.reduce((a, p) => a + p.failed, 0), follow, family,
        conduct: conductResult(pl, get, fig),
        sdPlan: pl.sdPlan || null, sdCentre: fig(get('sdcentre')), sdAlt: fig(get('sdalt')),
        searchSkipped, fewer: searchOut('fewer'), neyman: searchOut('neyman'),
      };
    }
    return { step, progress, result };
  }
  // conduct.js figures: none lost, one lost on each side, without the look, 0.05 at each look with no effect, the
  // chance of stopping at the look and the expected number used (with and without the effect).
  function conductResult(pl, get, fig) {
    const cd = pl.spec.conduct; if (!cd) return null;
    const out = { nolost: fig(get('nolost')), oneEach: fig(get('oneeach')), fixed: fig(get('fixed')), naiveNull: fig(get('naivenull')) };
    if (cd.look) {
      const planned = cd.look.planned.reduce((a, b) => a + b, 0), atLook = cd.look.look.reduce((a, b) => a + b, 0), m = get('main'), n = get('null');
      const stop = p => (p && p.done ? p.stops / p.done : null), used = s => (s == null ? null : planned - s * (planned - atLook));
      Object.assign(out, { stopEffect: stop(m), stopNull: stop(n), planned, atLook, usedEffect: used(stop(m)), usedNull: used(stop(n)) });
    }
    return out;
  }
  // All at once (the checks, and the tester's own tests). The page uses job() in slices.
  function run(pl) { const j = job(pl); j.step(null); return j.result(); }
  const api = { plan, job, run, share, once, study, trial, pOf, signOf, seedOf, baseSeed, fmix32, sexSdOf, CURVE, SD_RANGE, SEX_SD, ALPHA };
  G.TrialPowerSim = api;
})();

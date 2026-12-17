// Two or three factors with every interaction for counts, scores and yes or no (job dead-ends, 5 Dec 2026): `nbthreeway` and
// `nbtwoway` (negative binomial, rate ratios), `ordinal3` and `ordinal2` (proportional odds, cumulative odds ratios), `logit3`
// and `logit2` (logistic, odds ratios), the engine's threefactor.mjs, counts.mjs and ordinal.mjs: Type III likelihood-ratio tests in the sum-to-zero coding, the highest interaction read first;
// where an interaction with the treatment is present its ratio is given at each level of the factors it depends on, otherwise
// averaged; profile-likelihood intervals, Holm across the ratios. The negative binomial models' tests are withheld by the engine (its LR test
// gives too many false alarms at every size measured; threefactor.mjs NB_LR_MIN_CELL, counts.mjs): the rate ratios of every combination are
// given as estimates, with no P and no interval, and the page says why. Numbers come only from the engine; the figure is drawn
// here from the engine's cells (the figure code has no three-factor graph), one panel for each combination of the second and
// third factors, as families/coxfactors.js. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const THREE = ['nbthreeway', 'ordinal3', 'logit3'], IDS = THREE.concat('nbtwoway', 'ordinal2', 'logit2');
  const TESTS = Object.fromEntries(IDS.map(id => [id, { input: { kind: 'variables' }, extra: [], report: true }]));
  const NAMES = { nbthreeway: 'Negative binomial model with all three questions and every interaction (rate ratios)',
    ordinal3: 'Proportional-odds model with all three questions and every interaction (cumulative odds ratios)',
    logit3: 'Logistic model with all three questions and every interaction (odds ratios)',
    nbtwoway: 'Negative binomial model with both questions and their interaction (rate ratios)',
    ordinal2: 'Proportional-odds model with both questions and their interaction (cumulative odds ratios)',
    logit2: 'Logistic model with both questions and their interaction (odds ratios)' };
  /* each test's model and ratio in words: [model, ratio, ratios, above 1 means, the outcome] */
  const KIND = { nbthreeway: { model: 'Negative binomial model', the: 'the negative binomial model', ratio: 'Rate ratio', ratios: 'Rate ratios', above: 'above 1: more', what: 'the rate' },
    ordinal3: { model: 'Proportional-odds model', the: 'the proportional-odds model', ratio: 'Cumulative odds ratio', ratios: 'Cumulative odds ratios', above: 'above 1: higher scores', what: 'the odds of a higher score' },
    logit3: { model: 'Logistic model', the: 'the logistic model', ratio: 'Odds ratio', ratios: 'Odds ratios', above: 'above 1: a yes more likely', what: 'the odds of a yes' } };
  KIND.nbtwoway = KIND.nbthreeway; KIND.ordinal2 = KIND.ordinal3; KIND.logit2 = KIND.logit3;
  /* the kind of outcome: counts, scores or yes or no */
  const base = id => (/^nb/.test(id) ? 'nb' : /^ordinal/.test(id) ? 'ordinal' : 'logit');
  /* the engine's `by` (a name, or a list of one or two) as a list */
  const byOf = pr => { const b = (pr && pr.factors) ? pr.factors.by : null; return Array.isArray(b) ? b : b != null ? [b] : []; };
  /* the engine's tests as rows: a list (Type III), or ordinal2's one interaction test */
  const rowsOf = pr => (!pr || !pr.test ? [] : Array.isArray(pr.test.rows) ? pr.test.rows : [pr.test]);
  const NB = ' ', TIMES = '×';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  /* a ratio: two decimals, or two significant digits below 0.1 (as survival.js and coxfactors.js) */
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pEqC = (...a) => R.P.main(pEq(...a));   /* a check on the Result page: P < 0.001 alone, the exact value is in All the details (wording job, 7 Dec 2026) */
  const pHolm = c => R.P.bound(`P${NB}=${NB}${R.P.text(c.pHolm, c.pHolmShown, false)}`);
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  const cellName = lv => lv.join(', ');
  const withheld = pr => !!pr && pr.test === null && !!pr.testReason;

  /* ---------------- the datasheet: the group and the value of each unit (the hand-over finds the columns) ---------------- */
  function gather({ t, X, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark three columns to compare and a measurement column in the datasheet.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return need;
    const jg = w.group, jy = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(jy, r);
      if (!g && !v) continue;
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jy].name,
      decimals: X.decimals(t, jy), others: [], holder: '' };
  }
  function screen(d, an, { tr, trn, PL, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), ids = live.map(r => r.id), unique = new Set(ids).size === ids.length;
    return { card: tr('Compare across three factors'), title: tr('Compare across three factors'),
      heads: [tr('Columns'), tr('Groups'), tr('Per group'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol].join(', '), d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[unique, tr('One row per {one}', { one: s.one })], [d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })]] };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    const ks = keysOf(input), three = THREE.includes(id);
    if (!isRec(input) || !Array.isArray(input.response) || ks.length !== (three ? 3 : 2) || !ks.every(k => Array.isArray(input[k]))) return three ? 'test_needs_three_factors' : 'test_needs_two_factors';
    const n = input.response.length;
    if (!ks.every(k => input[k].length === n)) return 'columns_differ_in_length';
    if (input.cluster || input.strata || (input.block && id !== 'logit2')) return 'units_sharing_a_holder_not_run_yet';
    return new Set(input.factor.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* the hand-over's columns of the factors: factor, B and C (three), or factor and by (two) */
  const keysOf = x => (!isRec(x) ? [] : Array.isArray(x.B) ? ['factor', 'B', 'C'] : ['factor', 'by']);
  function cellsOf(x) {
    const ks = keysOf(x), lv = ks.map(k => [...new Set(x[k].map(String))]), out = [];
    const walk = (j, at) => { if (j === ks.length) { const idx = x.response.map((_, i) => i).filter(i => ks.every((k, m) => String(x[k][i]) === at[m])); if (idx.length) out.push({ lv: at, idx }); return; }
      for (const v of lv[j]) walk(j + 1, at.concat(v)); };
    walk(0, []);
    return out;
  }
  function input(b) {
    const x = b.input, names = b.columns && Array.isArray(b.columns.names) ? b.columns.names.map(String) : [];
    const blk = b.columns && Array.isArray(b.columns.blocks) ? b.columns.blocks.map(String) : [];
    const groups = cellsOf(x).map(c => Object.assign({ name: cellName(c.lv), values: c.idx.map(i => x.response[i]), lv: c.lv, fac: names }, blk.length ? { blk } : {}));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  async function runs(A, id, inp, options, unit, call) {
    if (unit && Number.isFinite(unit.rows) && unit.rows !== unit.n) return { ok: false, reason: 'units_with_more_than_one_row_not_run_yet' };
    const primary = await call(A, id, inp, options);
    return { primary, robustness: [], power: null, means: [] };
  }
  /* the engine ran the plan's model: Type III likelihood ratio at the planned level (nbthreeway: the tests withheld), the ratios against the control, Holm */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.effect && pr.effect.family && /^holm/.test(String(pr.effect.family.adjustment)) && pr.effect.family.rule === 'each_against_control'
    && (withheld(pr) || (pr.test && (pr.test.alpha === undefined || pr.test.alpha === an.alpha) && (pr.test.type === 3 || typeof pr.test.term === 'string'))));

  /* ---------------- the plan ---------------- */
  /* the question flow's three-question route (choice.js) names the third factor as a block marked factor: true; it is the model's third
     factor, not something allowed for (as families/coxfactors.js) */
  const third = (c, b) => !!b && (b.factor === true || (c.factors === 'three' && !!c.f3 && b.col === c.f3));
  const plans = (c, g) => { const k = c.k || g.length, list = Array.isArray(c.blocks) ? c.blocks : Array.isArray(c.blockRoles) ? c.blockRoles : null,
      blocks = list ? list.filter(b => !third(c, b)).length : c.blocks;
    /* logit2 takes what is allowed for as main effects only (job dead-paths-3b, two science checks, 6 Dec 2026) */
    return k >= 2 && (!blocks || c.id === 'logit2') && !c.cluster && !c.summary && !c.start && !c.log && !c.reps && !c.period && !c.mixed && !c.family; };
  const planWords = (id, o, tr) => ({ nbthreeway: tr('Negative binomial model with the three factors and every interaction, rate ratios against the first group'),
    ordinal3: tr('Proportional-odds model with the three factors and every interaction (likelihood-ratio tests), cumulative odds ratios against the first group, Holm-adjusted, two-sided'),
    logit3: tr('Logistic model with the three factors and every interaction (likelihood-ratio tests), odds ratios against the first group, Holm-adjusted, two-sided'),
    nbtwoway: tr('Negative binomial model with both factors and their interaction, rate ratios against the first group'),
    ordinal2: tr('Proportional-odds model with both factors and their interaction (likelihood-ratio tests), cumulative odds ratios against the first group, Holm-adjusted, two-sided'),
    logit2: tr('Logistic model with both factors and their interaction (likelihood-ratio tests), odds ratios against the first group, Holm-adjusted, two-sided') })[id] || '';
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => base(id) === 'nb'
    ? { level: tr('No P value: the rate ratios of every combination are given as estimates'), comparisons: tr('Rate ratios against the first group, in each combination') }
    : { level: tr('Significance level {a}, the highest interaction first, then the ratios, Holm-adjusted', { a: alpha }), comparisons: tr('Ratios against the first group, Holm-adjusted') };

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, id = R0.primary.test, a = p.plan.answers, s = PL().subj(a), g0 = D.groups[0] || {}, fac = Array.isArray(g0.fac) ? g0.fac : [];
    const by = byOf(pr), three = by.length === 2;
    const F = colName(fac[0] || D.groupCol) || tr('first factor'), B = colName(fac[1]) || tr('second factor'), C = three ? colName(fac[2]) || tr('third factor') : '';
    /* a term's parts by the engine's keys (factor, the by names) and the references' (A, B, C) */
    const key = Object.assign({ factor: F, A: F, B, C }, by[0] ? { [by[0]]: B } : {}, by[1] ? { [by[1]]: C } : {}), term = t => String(t).split(':').map(k => key[k] || k).join(NB + TIMES + NB);
    const um = /\(([^)]*)\)\s*$/.exec(String(D.measureCol || ''));
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || (pr.test && pr.test.alpha) || 0.05, ef = pr.effect || {};
    /* what was allowed for (logit2; job dead-paths-3b): named in the model's words, with no interaction assumed */
    const blk = (Array.isArray(g0.blk) ? g0.blk : []).map(colName), K0 = KIND[id] || KIND.logit3, allow = blk.length ? blk.map(lower1).join(' ' + tr('and') + ' ') : '';
    const K = allow ? Object.assign({}, K0, { model: (blk.length > 1 ? tr('{model}, allowing for {b} as main effects only', { model: K0.model, b: allow }) : tr('{model}, allowing for {b} as a main effect only', { model: K0.model, b: allow })) }) : K0;
    return { id, kind: base(id), three, by, K, allow, nAllow: blk.length, R0, D, pr, s, F, B, C, term, ef, cons: ef.contrasts || [], inter: pr.interaction || {}, alpha, many: s.many, one: s.one,
      y: colName(D.measureCol) || D.measure, unit: um ? um[1] : '', held: withheld(pr), poisson: !!(pr.model && pr.model.fallback && pr.model.fallback.to === 'poisson') };
  }
  /* a level is named with its factor when the bare name could be read as another factor's level (as coxfactors.js) */
  const atWords = (x, c, tr) => {
    const lv = x.pr.levels || {}, fk = x.pr.factors || {}, by = x.by, name = { [by[0]]: x.B, [by[1]]: x.C };
    const clash = k => { const v = String(c.at[k]); return [fk.factor, ...by].some(f => f !== k && (lv[f] || []).map(String).includes(v)); };
    const at = isRec(c.at) ? by.filter(k => c.at[k] !== undefined && c.at[k] !== null).map(k => (clash(k) ? `${lower1(name[k])} ${c.at[k]}` : String(c.at[k]))) : [];
    return at.length ? tr('in {l}', { l: at.join(' ' + tr('and') + ' ') }) : ''; };
  const ci = (c, tr) => `${c.ciOpen && c.ciOpen[0] ? '0' : ratio(c.ci[0])} ${tr('to')} ${c.ciOpen && c.ciOpen[1] ? '∞' : ratio(c.ci[1])}`;
  const hasCi = c => Array.isArray(c.ci) && c.ci.length === 2;
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each finding with its P; the model, LR χ² and Holm are in All the
     details. The report keeps the full words. */
  function words(x, kit, plain) {
    const { tr } = kit, i = x.inter, f = lower1(x.F), y = lower1(x.y), K = x.K;
    const atList = Array.isArray(x.ef.at) ? x.ef.at : x.ef.report === 'simple_effects' && !x.three ? [x.by[0]] : [];
    const byWhat = atList.map(k => lower1(k === x.by[0] || k === 'B' ? x.B : x.C));
    const three = x.three ? `${x.F}${NB}${TIMES}${NB}${x.B}${NB}${TIMES}${NB}${x.C}` : `${x.F}${NB}${TIMES}${NB}${x.B}`;
    const among = x.three ? tr('in each combination of {b} and {c}', { b: lower1(x.B), c: lower1(x.C) }) : tr('at each level of {b}', { b: lower1(x.B) });
    const item = c => { const at = atWords(x, c, tr); return `${ratio(c.estimate)}${at ? ' ' + at : ''}${hasCi(c) && fin(c.pHolm) ? ` (${(plain ? tr('95%{nb}CI {r}, {p}', { nb: NB, r: ci(c, tr), p: (x.cons.length > 1 ? tr('adjusted') + ' ' : '') + pHolm(c) }) : tr('95%{nb}CI {r}; {p}', { nb: NB, r: ci(c, tr), p: tr('Holm-adjusted') + ' ' + pHolm(c) }))})` : ''}`; };   /* an adjusted P says so (review, 6 Dec 2026) */
    const of0 = (x.cons[0] || {}).of || ['', ''];
    const sameOf = x.cons.every(c => c.of[0] === of0[0] && c.of[1] === of0[1]);
    const rk = lower1(K.ratio), ab = tr(K.above);
    const body = sameOf ? tr('the {ratio} for {a} against {c} ({above}) was {items}', { ratio: rk, a: of0[0], c: of0[1], above: ab, items: kit.list ? kit.list(x.cons.map(item)) : x.cons.map(item).join('; ') })
      : x.cons.map((c, j) => tr('the {ratio} for {a} against {b}{above} was {it}', { ratio: rk, a: c.of[0], b: c.of[1], above: j ? '' : ` (${ab})`, it: item(c) })).join('; ');
    if (x.held) {
      /* the engine withholds P values and intervals at small cell sizes (only point estimates are reported) */
      const why = tr('because inferential tests are withheld at this small cell size');
      const lead = plain ? (x.poisson ? tr('Rate ratios from the Poisson model (the counts varied no more than it expects) are given as estimates only, without P values or intervals, {why}.', { why }) : tr('Rate ratios are given as estimates only, without P values or intervals, {why}.', { why }))
        : (x.poisson ? tr('Rate ratios from the Poisson model with {term} and every interaction (the counts varied no more than it expects) are given as estimates only, without P values or intervals, {why}.', { term: three, why }) : tr('Rate ratios from the negative binomial model with {term} and all interactions are given as estimates only, without P values or intervals, {why}.', { term: three, why }));
      return [lead, x.cons.length ? `${R.cap1(tr('{among}, {body}', { among, body }))}.` : ''].filter(Boolean);
    }
    const lrOf = r => tr('LR χ²({d}){nb}={nb}{v}, {p}', { d: r.df, v: num(r.value, 2), p: pEq(r), nb: NB });
    const rowOf = t => rowsOf(x.pr).find(r => r.term === t || r.term === t.replace(/^A(?=:)/, 'factor'));
    const reason = x.ef.reason, twoWays = x.three ? ['A:B', 'A:C'].filter(t => atList.includes(t === 'A:B' ? 'B' : 'C') || atList.includes(t === 'A:B' ? x.by[0] : x.by[1])).map(rowOf).filter(Boolean) : [];
    let lead;
    const bw = byWhat.join(' ' + tr('and') + ' '), others = x.three ? tr('{b} and {c}', { b: lower1(x.B), c: lower1(x.C) }) : lower1(x.B);
    if (plain) {
      if (x.ef.report === 'simple_effects' && byWhat.length && (reason === 'three_way_interaction_present' || (!x.three && reason === 'interaction_present'))) lead = x.three ? tr('The effect of {f} on {y} depended on {b} and {c} together ({p}).', { f, y, b: lower1(x.B), c: lower1(x.C), p: pEq(i) }) : tr('The effect of {f} on {y} depended on {b} ({p}).', { f, y, b: bw, p: pEq(i) });   /* three factors: the P is the three-way term's (science review, 6 Dec 2026) */
      else if (x.ef.report === 'simple_effects' && byWhat.length && reason !== 'asked_each_level' && twoWays.length) {
        const nm = r => (/:(B|by)$/.test(r.term) || r.term.split(':')[1] === x.by[0] ? lower1(x.B) : lower1(x.C));
        lead = tr('The effect of {f} on {y} depended on {list}.', { f, y, list: twoWays.map(r => tr('{w} ({p})', { w: nm(r), p: pEq(r) })).join(' ' + tr('and on') + ' ') })
          + ' ' + tr('There was no significant three-way interaction between {f}, {b} and {c} ({p}).', { f, b: lower1(x.B), c: lower1(x.C), p: pEq(i) });
      } else if (x.ef.report === 'simple_effects' && byWhat.length) lead = x.three ? tr('The effect of {f} on {y} is given in each combination of {bw}, as requested (three-way interaction: {p}).', { f, y, bw, p: pEq(i) }) : tr('The effect of {f} on {y} is given at each level of {b}, as requested (interaction of {f} and {b}: {p}).', { f, y, b: bw, p: pEq(i) });
      else { const sig = x.cons.some(c => c.pHolm < x.alpha);
        lead = x.three ? tr('There was no significant interaction between {f}, {b} and {c} for {y} ({p}).', { f, b: lower1(x.B), c: lower1(x.C), y, p: pEq(i) }) : tr('There was no significant interaction between {f} and {b} for {y} ({p}).', { f, b: others, y, p: pEq(i) }); }
      if (x.allow) lead += ' ' + tr('The model allowed for {b} as {n} (no interaction with {it} was assumed).', { b: x.allow, n: x.nAllow > 1 ? tr('main effects') : tr('a main effect'), it: x.nAllow > 1 ? tr('them') : tr('it') });   /* the Result page names what was allowed for (test E4) */
      lead = R.P.bound(lead);
    } else if (x.ef.report === 'simple_effects' && byWhat.length && (reason === 'three_way_interaction_present' || (!x.three && reason === 'interaction_present'))) lead = R.sciLine(tr('The effect of {f} on {y} depended on {b}', { f, y, b: byWhat.join(' ' + tr('and') + ' ') }), tr('({model}, {term} interaction: {lr})', { model: K.model, term: three, lr: lrOf(i) }));
    else if (x.ef.report === 'simple_effects' && byWhat.length && reason !== 'asked_each_level' && twoWays.length)
      lead = R.sciLine(tr('The effect of {f} on {y} depended on {b}', { f, y, b: byWhat.join(' ' + tr('and') + ' ') }),
        tr('({model}; {two}; {term} interaction not significant: {lr})', { model: K.model, term: three, lr: lrOf(i), two: twoWays.map(r => tr('{term} interaction: {lr}', { term: x.term(r.term), lr: lrOf(r) })).join('; ') }));
    else if (x.ef.report === 'simple_effects' && byWhat.length)
      lead = R.sciLine(tr('The effect of {f} on {y}, in each combination of {b}', { f, y, b: byWhat.join(' ' + tr('and') + ' ') }), tr('({model}, {term} interaction: {lr})', { model: K.model, term: three, lr: lrOf(i) }));
    else lead = R.sciLine(x.three ? tr('There was no significant interaction between {f}, {b} and {c} for {y}', { f, b: lower1(x.B), c: lower1(x.C), y }) : tr('There was no significant interaction between {f} and {b} for {y}', { f, b: others, y }),
      tr('({model}, {lr})', { model: lower1(K.model), lr: lrOf(i) }));
    const avg = x.ef.report !== 'simple_effects' ? (x.three ? tr('Across all {b} and {c} groups, ', { b: lower1(x.B), c: lower1(x.C) }) : tr('Across all {b} groups, ', { b: lower1(x.B) })) : '';
    const note = !plain && x.cons.length > 1 && hasCi(x.cons[0]) ? ' ' + tr('The 95% CIs are not adjusted for multiple comparisons.') : '';
    return [lead, x.cons.length ? `${R.cap1(avg + body)}.${note}` : ''].filter(Boolean);
  }
  function checks(x, tr) {
    const ck = x.pr.checks || [], out = [], find = id => ck.find(c => c.id === id);
    const od = find('overdispersion'), po = find('proportional_odds'), br = find('proportional_odds_brant'), epc = find('events_per_coefficient'), size = find('units_per_cell'), m = x.pr.model || {};
    if (!od && x.kind === 'nb' && fin(m.pearsonRatio)) out.push({ label: tr('Overdispersion'), text: tr('the counts vary {v} times as much as the model expects', { v: num(m.pearsonRatio, 2) }) + (fin(m.theta) ? ` (θ${NB}=${NB}${num(m.theta, 2)})` : '') });
    if (od) out.push({ label: tr('Overdispersion'), text: fin(od.value) ? tr('the counts vary {v} times as much as a Poisson model expects', { v: num(od.value, 2) }) + (fin(m.theta) ? ` (θ${NB}=${NB}${num(m.theta, 2)})` : '') : tr('not judged') });
    if (m.fallback && m.fallback.to === 'poisson') out.push({ label: tr('Model'), text: tr('the counts vary no more than a Poisson model expects, so the Poisson model was used') });
    if (po) out.push({ label: tr('Proportional odds'), text: !fin(po.p) ? tr('not judged') : (po.outcome === 'departure' ? tr('evidence that a factor acts differently at different score cut-offs, so each ratio is an average over the cut-offs') : tr('no factor acted significantly differently at different score cut-offs'))
      + ` (${tr('LR χ²({d}){nb}={nb}{v}, {p}', { d: po.df, v: num(po.value, 2), p: pCheck(po.p), nb: NB })}` + (br && fin(br.p) ? `; ${tr('Brant χ²({d}){nb}={nb}{v}, {p}', { d: br.df, v: num(br.value, 2), p: pCheck(br.p), nb: NB })}` : '') + ')' });
    if (epc) out.push({ label: tr('Events per coefficient'), text: epc.outcome === 'few' ? tr('{v} ({e} events, {c} coefficients): fewer than 10, so treat the intervals as approximate', { v: num(epc.value, 1), e: epc.events, c: epc.coefficients })
      : tr('{v} ({e} events, {c} coefficients)', { v: num(epc.value, 1), e: epc.events, c: epc.coefficients }) });
    if (m.method === 'firth') out.push({ label: tr('Separation'), text: tr("a combination had only yes or only no answers, so the model was fitted by Firth's penalised likelihood, as planned") });
    if (size) { const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
      out.push({ label: tr('Group sizes'), text: lo === hi ? tr('equal, {n} {many} in each', { n: lo, many: x.many }) : tr('unequal, from {lo} to {hi} {many} per group', { lo, hi, many: x.many }) }); }
    const sens = x.pr.sensitivity;
    if (sens && sens.id === 'type_2' && sens.result) {
      const r = (sens.result.rows || []).find(q => q.term === x.inter.term), clear = r && r.p < x.alpha, was = !!x.inter.present;
      if (r) out.push({ id: 'type2', label: tr('Type II tests'), text: clear === was ? tr('the {t} interaction was judged in the same direction ({p})', { t: x.term(x.inter.term), p: pEqC(r) }) : tr('the {t} interaction was judged differently ({p}), so it is uncertain', { t: x.term(x.inter.term), p: pEqC(r) }) });
    }
    return out;
  }
  const scoresOf = x => ((x.pr.scoreLevels || (x.pr.levels && x.pr.levels.score)) || []).map(String);
  /* each combination: n, then the mean count, the counts of each score, or the yeses */
  function tableData(x, tr) {
    const fk = x.pr.factors || {}, keys = [fk.factor].concat(x.by), lv = c => keys.map(k => String(c.levels[k])), names = x.three ? [x.F, x.B, x.C] : [x.F, x.B];
    const cells = x.pr.cells || [];
    if (x.kind === 'ordinal') return { head: names.concat('n', scoresOf(x)), rows: cells.map(c => lv(c).concat([String(c.n)], (c.counts || []).map(String))) };
    if (x.kind === 'logit') return { head: names.concat('n', tr('Yes (%)')), rows: cells.map(c => lv(c).concat([String(c.n), `${c.yes} (${num(100 * c.share, 0)})`])) };
    return { head: names.concat('n', tr('Mean {y}', { y: lower1(x.y) }) + (x.unit ? ` (${x.unit})` : '')), rows: cells.map(c => lv(c).concat([String(c.n), num(c.mean, 2)])) };
  }

  /* ---------------- the figure: one panel for each combination of the second and third factors ---------------- */
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', PAL = ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#F0E442', '#999999'];
  const TX = (x0, y0, t, o) => `<text x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" font-size="13" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const LN = (x1, y1, x2, y2) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`;
  /* a round step for an axis from 0 to top */
  const stepOf = top => { const raw = (top || 1) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag; return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag; };
  /* the figure stands alone (job figure-words, 5 Dec 2026; Daniel on the cricket sheets: "should the male and female be two separate
     graphs? ... the legend is not clear ... can the dot plots not be on one graph?"; "the share of crickets graph is not clear, it
     cannot stand alone"). One graph on one shared y-axis: the treatment's levels side by side within each level of the second factor
     (values compared on a common scale are read most accurately: Cleveland and McGill 1984, J Am Stat Assoc 79:531), both factors
     named in two label rows under the axis. Counts and yes or no: the third factor (sex) is a colour in the same graph, named in the
     key; every single count is a dot and each mean a square (as the two-way ANOVA figure). Ordered scores: the colours are the scores
     (the key's title is the score's name), so a third factor gets one panel each on the same y-axis, titled with its name and level.
     The key stands outside the plotting area. Okabe-Ito colours. */
  function chart(x, tr) {
    const fk = x.pr.factors || {}, by = x.by, lv = x.pr.levels || {}, A = (lv[fk.factor] || []).map(String), Bs = (lv[by[0]] || []).map(String), Cs = x.three ? (lv[by[1]] || []).map(String) : [null];
    const cells = x.pr.cells || [], cellOf = (a, b, c) => cells.find(q => String(q.levels[fk.factor]) === a && String(q.levels[by[0]]) === b && (c === null || String(q.levels[by[1]]) === c));
    const nameOf = (a, b, c) => cellName(c === null ? [a, b] : [a, b, c]);
    if (!A.length || !Bs.length || !Cs.length || !cells.length) return null;
    const sl = scoresOf(x), share = x.kind !== 'nb', ord = x.kind === 'ordinal';
    const panels = ord ? Cs : [null], inside = ord ? [null] : Cs;   /* scores: a panel per level of the third factor; else its levels side by side, in colour */
    const valuesOf = (a, b, c) => { const g = x.D.groups.find(z => z.name === nameOf(a, b, c)); return g ? g.values.filter(fin) : []; };
    const top = share ? 1 : Math.max(...cells.map(c => Math.max(c.mean || 0, ...valuesOf(String(c.levels[fk.factor]), String(c.levels[by[0]]), x.three ? String(c.levels[by[1]]) : null)))) || 1;
    const st = share ? 0.25 : stepOf(top), yMax = share ? 1 : Math.ceil(top / st - 1e-9) * st || st;
    const sub = inside.length, unit = ord ? 30 : sub > 1 ? 27 * sub + 4 : 34, slot = unit + 14, cluster = A.length * slot + 18;
    /* the label rows under the axis: the treatment's levels, then the second factor's; their names stand to the left of the rows */
    const rowName = [cut(x.F, 22), cut(x.B, 22)], nameW = Math.ceil(6.6 * Math.max(...rowName.map(t => t.length))) + 8;
    const L0 = Math.max(64, nameW + 8), PW = Bs.length * cluster + 16, PH = 180, T0 = ord && x.three ? 34 : 18, rows = 40;
    const keyItems = ord ? sl.slice(0, 8) : sub > 1 ? Cs : [], keyTitle = ord ? cut(x.y, 26) : sub > 1 ? cut(x.C, 26) : '';
    const keyW = keyItems.length ? Math.ceil(6.6 * Math.max(keyTitle.length, ...keyItems.map(o => String(o).length + 3))) + 24 : 0;
    const W = L0 + PW * panels.length + (panels.length - 1) * 14 + keyW + 10, H = T0 + PH + rows + 14;
    /* a factor in colour: the muted pair of the two-way figure (families/factors.js, Daniel's pick of 6 Dec 2026); the scores keep their own five colours */
    const MUTED = ['#2f5f8a', '#d1a054', '#8fb0cf', '#8a6a3b'], colour = (ci, ai) => (sub > 1 ? MUTED[ci % MUTED.length] : MUTED[0]);
    let s = '';
    panels.forEach((pc, pi) => {
      const x0 = L0 + pi * (PW + 14), y0 = T0, yb = y0 + PH, Y = v => yb - (PH - 10) * v / yMax;
      if (pc !== null) s += TX(x0 + PW / 2, y0 - 12, cut(`${x.C}: ${pc}`, 30), ' text-anchor="middle" font-weight="600"');
      s += LN(x0, y0, x0, yb) + LN(x0, yb, x0 + PW, yb);
      for (let v = 0; v <= yMax + 1e-9; v += st) s += LN(x0 - 4, Y(v), x0, Y(v)) + (pi === 0 ? TX(x0 - 7, Y(v) + 4, share ? String(Math.round(v * 100)) : String(+v.toFixed(4)), ' text-anchor="end"') : '');
      Bs.forEach((b, bi) => {
        const cx0 = x0 + 12 + bi * cluster;
        A.forEach((a, ai) => {
          const u = cx0 + ai * slot + slot / 2;
          s += TX(u, yb + 16, cut(a, 10), ' text-anchor="middle"');
          inside.forEach((c, ci) => {
            const q = cellOf(a, b, pc !== null ? pc : c); if (!q) return;
            const w = sub > 1 ? 18 : 24, ux = sub > 1 ? u - unit / 2 + 2 + 27 * ci + 13 : u, col = colour(ci, ai);
            if (x.kind === 'logit') s += `<rect x="${(ux - w / 2).toFixed(1)}" y="${Y(q.share).toFixed(1)}" width="${w}" height="${(yb - Y(q.share)).toFixed(1)}" fill="${col}"/>`;
            else if (ord) { let acc = 0; (q.counts || []).forEach((k, j) => { const v = q.n ? k / q.n : 0; s += `<rect x="${(ux - w / 2).toFixed(1)}" y="${Y(acc + v).toFixed(1)}" width="${w}" height="${(Y(acc) - Y(acc + v)).toFixed(1)}" fill="${PAL[j % PAL.length]}" stroke="#fff" stroke-width="0.6"/>`; acc += v; }); }
            else {
              const vals = valuesOf(a, b, pc !== null ? pc : c), seen = new Map();
              /* tied counts side by side in rows of five to the left of the mean, each further row a little higher (a jittered strip) */
              vals.forEach(v => { const key = v.toFixed(6), k = seen.get(key) || 0; seen.set(key, k + 1);
                const col5 = k % 5, row = Math.floor(k / 5), dy = -row * 3;
                s += `<circle cx="${(ux - 11 + col5 * 3.2).toFixed(1)}" cy="${(Y(v) + dy).toFixed(1)}" r="1.9" fill="${col}" fill-opacity="0.6"/>`; });
              s += `<path d="M${(ux + 3).toFixed(1)} ${Y(q.mean).toFixed(1)}H${(ux + 12).toFixed(1)}" stroke="${INK}" stroke-width="1.8"/>`;   /* the mean: a tick beside the dots, as the two-way figure's bracket (no interval: the engine gives none here) */
            }
          });
        });
        s += TX(cx0 + A.length * slot / 2, yb + 34, cut(b, 18), ' text-anchor="middle"');
        if (bi > 0) s += `<line x1="${(cx0 - 9).toFixed(1)}" y1="${yb + 4}" x2="${(cx0 - 9).toFixed(1)}" y2="${yb + 38}" stroke="#c3c9d0" stroke-width="0.8"/>`;
      });
      if (pi === 0) { s += TX(x0 - 7, yb + 16, rowName[0], ' text-anchor="end" font-weight="600"'); s += TX(x0 - 7, yb + 34, rowName[1], ' text-anchor="end" font-weight="600"'); }
    });
    const yTitle = x.kind === 'nb' ? `${x.y}${x.unit ? ` (${x.unit})` : ''}` : x.kind === 'logit' ? tr('{y} (%)', { y: x.y }) : tr('{many} at each score (%)', { many: cap1(x.many) });
    s += `<text transform="translate(14 ${(T0 + PH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="13" fill="${INK}">${esc(cut(yTitle, 44))}</text>`;
    if (keyItems.length) { const lx = L0 + PW * panels.length + (panels.length - 1) * 14 + 16;
      s += TX(lx, T0 + 8, keyTitle, ' font-weight="600"');
      keyItems.forEach((o, j) => { s += `<rect x="${lx}" y="${T0 + 18 + j * 18}" width="11" height="11" fill="${ord ? PAL[j % PAL.length] : MUTED[j % MUTED.length]}"/>` + TX(lx + 17, T0 + 28 + j * 18, cut(o, 14)); }); }
    return { svg: s, w: W, h: H };
  }
  const cap1 = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  function legendOf(x, tr) {
    const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
    const n = lo === hi ? tr('n = {n} {many} per group', { n: lo, many: x.many }) : tr('n = {lo} to {hi} {many} per group', { lo, hi, many: x.many });
    const v = { a: lower1(x.F), b: lower1(x.B), c: x.three ? lower1(x.C) : '', y: lower1(x.y), many: x.many, n, Y: x.y, one: x.one };
    if (x.kind === 'ordinal') return x.three ? tr('Share of {many} at each score of {y} (colours; key) by {a} within each level of {b}, one panel for each {c} ({n}).', v) : tr('Share of {many} at each score of {y} (colours; key) by {a} within each level of {b} ({n}).', v);
    if (x.kind === 'logit') return x.three ? tr('Share of {many} with a yes for {y} by {a} within each level of {b}; {c} in colour (key) ({n}).', v) : tr('Share of {many} with a yes for {y} by {a} within each level of {b} ({n}).', v);
    return x.three ? tr('{Y} by {a} within each level of {b}; {c} in colour (key). Dots are single {many}; the tick beside them is the mean ({n}).', v) : tr('{Y} by {a} within each level of {b}. Dots are single {many}; the tick beside them is the mean ({n}).', v);
  }
  const svgOf = (x, tr, sized) => { const c = chart(x, tr); if (!c) return null;
    const lab = esc(legendOf(x, tr)), wMm = Math.round(c.w * 25.4 / 96 * 10) / 10, hMm = Math.round(c.h * 25.4 / 96 * 10) / 10;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg"${sized ? ` width="${wMm}mm" height="${hMm}mm"` : ''} viewBox="0 0 ${c.w.toFixed(1)} ${c.h.toFixed(1)}" font-family="Lexend,sans-serif" role="img" aria-label="${lab}">${c.svg}</svg>`, w: wMm, h: hMm }; };
  function drawn(kit, x) {
    const { el, tr } = kit, g = svgOf(x, tr, false);
    if (!g) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: g.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legendOf(x, tr)), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), ck = checks(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i < 3 ? 'lv' : null }))))));
    const box = el('div', { class: 'ftab' }, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))) : null);
    return { words: words(x, kit, true), table: box, figure: drawn(kit, x) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = facts(p, kit), pr = x.pr, n = pr.counts.total, K = x.K;
    const lrTable = rows => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Term'), 'df', tr('LR χ²'), 'P'].map(h => el('th', { text: h })))),
      el('tbody', {}, rows.map(r => el('tr', {}, [x.term(r.term), String(r.df), num(r.value, 2), R.P.cell(r.p, r.shown, r.belowFloor)].map(c => el('td', { text: c }))))));
    const sens = pr.sensitivity && pr.sensitivity.id === 'type_2' && pr.sensitivity.result ? pr.sensitivity.result.rows : null;
    const rr = x.cons.map(c => [tr('{a} against {b}', { a: c.of[0], b: c.of[1] }) + (atWords(x, c, tr) ? ' ' + atWords(x, c, tr) : ''),
      hasCi(c) && fin(c.pHolm) ? `${ratio(c.estimate)}, 95% CI ${ci(c, tr)}; LR χ²(${c.df}) = ${num(c.value, 2)}; ${tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, c.pHolmShown, false) })}` : `${ratio(c.estimate)} (${tr('estimate only')})`]);
    const terms = x.three ? tr('{a}, {b}, {c} and every interaction', { a: x.F, b: x.B, c: x.C }) : tr('{a}, {b} and their interaction', { a: x.F, b: x.B });
    const model = { nb: x.poisson ? tr('Poisson model (log link; the counts vary no more than it expects, so the Poisson model was used) with {t}', { t: terms }) : tr('Negative binomial model (log link, θ by maximum likelihood) with {t}', { t: terms }),
      ordinal: tr('Proportional-odds model (logit link) with {t}; likelihood-ratio tests; two-sided', { t: terms }),
      logit: tr('Logistic model with {t}; Type III likelihood-ratio tests, sum-to-zero coding; two-sided', { t: terms }) }[x.kind];
    const data = x.held ? [] : [el('h3', { text: Array.isArray(pr.test.rows) ? tr('Type III likelihood-ratio tests') : tr('Likelihood-ratio test of the interaction') }), lrTable(rowsOf(pr))].concat(sens ? [el('h3', { text: tr('Type II likelihood-ratio tests') }), lrTable(sens)] : []);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), model],
        x.held ? [tr('P values'), tr('none given: only point estimates are reported at this small cell size')] : [tr('Interaction read first'), `${x.term(x.inter.term)}: LR χ²(${x.inter.df}) = ${num(x.inter.value, 2)}, ${pEq(x.inter)}`],
        x.held ? [tr('Significance level'), tr('none (no test)')] : [tr('Significance level'), String(pr.test.alpha || x.alpha)]]),
      el('h3', { text: tr(K.ratios) }),
      kv([...rr, rr.length && !x.held ? [tr('Interval'), tr('profile likelihood; P values Holm-adjusted across the {n} ratios', { n: rr.length })] : null])];
    return { data, test, analysed: trn(n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (as coxfactors.js) ---------------- */
  function ofReport(c, kit) {
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const tr = kit.tr, D = { groups: r.input.groups, measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, decimals: m.decimals, groupCol: '' };
    /* the subject word: the writer's (c.one, c.many), else the report inputs' own (c.plan.unit, the sheet's subject), never "units" when a word is known (trial-gaps, 5 Dec 2026) */
    const pu = (c.plan && c.plan.unit) || {}, PL = () => ({ subj: () => ({ one: c.one || pu.one || tr('unit'), many: c.many || pu.many || tr('units') }) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || (pr.test && pr.test.alpha) }, robustness: r.robustness || [] }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const report = {
    about: (tid, prim, groups, { tr }) => {
      const pr = (prim && prim.result) || prim, pois = !!(pr && pr.model && pr.model.fallback && pr.model.fallback.to === 'poisson');
      const k0 = KIND[tid] || KIND.logit3, mdl = pois ? 'Poisson model' : k0.model, theM = pois ? 'the Poisson model' : k0.the;
      return { rank: false, control: '', testThe: tr(theM), testName: tr(mdl + (THREE.includes(tid) ? ' with three factors' : ' with two factors')) };
    },
    methodName(c, kit) { const x = ofReport(c, kit); return x && x.poisson ? kit.tr(x.three ? 'Poisson model with three factors' : 'Poisson model with two factors') : ''; },
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return '';
      const v = { a: lower1(x.F), t: (x.three ? tr('{a}, {b}, {c} and every interaction', { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C) }) : tr('{a}, {b} and their interaction', { a: lower1(x.F), b: lower1(x.B) }))
          + (x.allow ? tr(', with {b} as a main effect (no interaction with {it} was assumed)', { b: x.allow, it: x.nAllow > 1 ? tr('them') : tr('it') }) : ''),
        among: x.three ? tr('in each combination of {b} and {c}', { b: lower1(x.B), c: lower1(x.C) }) : tr('at each level of {b}', { b: lower1(x.B) }) };
      if (x.held && x.poisson) return tr('Poisson regression (log link; the counts varied no more than a Poisson model expects, so the Poisson model was used) with {t}. Only point estimates are reported at this small cell size; the rate ratio of {a} is given {among} without P values or confidence intervals', v);
      if (x.held) return tr('Negative binomial regression (log link, θ estimated by maximum likelihood) with {t}. Only point estimates are reported at this small cell size; the rate ratio of {a} is given {among} without P values or confidence intervals', v);
      if (!x.three && x.kind === 'ordinal') return tr('Proportional-odds (cumulative logit) model with {t}; the interaction tested first by a likelihood-ratio test. Where it is found, the cumulative odds ratio of {a} is given {among}, otherwise averaged; profile-likelihood 95% CIs, not adjusted, and Holm\'s adjustment of P across the ratios, two-sided', v);
      return tr('{model} with {t}; each term tested by a Type III likelihood-ratio test in the sum-to-zero coding, the highest interaction first. Where an interaction with {a} is found, the {ratio} of {a} is given at each level of the factor it depends on, otherwise averaged; profile-likelihood 95% CIs, not adjusted, and Holm\'s adjustment of P across the ratios, two-sided',
        Object.assign(v, { model: x.kind === 'ordinal' ? tr('Proportional-odds (cumulative logit) model') : tr('Logistic regression'), ratio: lower1(x.K.ratio) }));
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    names(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return {};
      const v = { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C) };
      return x.three ? { fOne: tr('combination of {a}, {b} and {c}', v), fMany: tr('combinations of {a}, {b} and {c}', v) } : { fOne: tr('combination of {a} and {b}', v), fMany: tr('combinations of {a} and {b}', v) };
    },
    methodsFirst(c, kit) {
      const { tr, rich, list } = kit, x = ofReport(c, kit); if (!x) return null;
      const fk = x.pr.factors || {}, lv = x.pr.levels || {}, keys = [fk.factor].concat(x.by), names = [x.F, x.B, x.C];
      const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns), pl = c.plan;
      const v = { n: c.total + c.missing, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', per: lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }), k: ns.length,
        fac: list(keys.map((k, i) => tr('{f} ({levels})', { f: lower1(names[i]), levels: (lv[k] || []).join(', ') }))) };
      return rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied, {per} in each of {k} combinations of {fac}.' : pl.latin ? '{n} {who} ({latin}) were studied, {per} in each of {k} combinations of {fac}.'
        : c.data.ids ? '{n} {who} ({ids}) were studied, {per} in each of {k} combinations of {fac}.' : '{n} {who} were studied, {per} in each of {k} combinations of {fac}.', v);
    },
    how(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return null;
      const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
      return { question: x.three ? tr('Whether {y} differs between the {a} groups, and whether that depends on {b} and {c}', { y: lower1(x.y), a: lower1(x.F), b: lower1(x.B), c: lower1(x.C) })
        : tr('Whether {y} differs between the {a} groups, and whether that depends on {b}', { y: lower1(x.y), a: lower1(x.F), b: lower1(x.B) }),
        unit: [tr('Groups and unit'), tr('{k} {many}, {per} {units} each. The {y} of each {one} was recorded.', { k: ns.length, many: c.fMany, per: lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }), units: c.many, y: lower1(x.y), one: c.one }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      const indep = row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      const n = x.cons.length;
      return [indep].concat(checks(x, tr).filter(q => q.id !== 'type2').map(q => row(q.label, q.text)),
        [row(tr('Several comparisons'), x.held ? tr('No P value is given, so none is adjusted') : n > 1 ? tr("{n} ratios are given, so a small P can arise by chance. Holm's adjustment was applied to the P of each ratio; the P of the main effects and of the interactions is not adjusted", { n: kit.cap(kit.word(n)) }) : tr('Only one ratio is given, so no adjustment was needed'))]);
    },
    draw(c, pageW, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return { ok: false, reason: tr('no figure is drawn for this test') };
      const g = svgOf(x, tr, true);
      return g ? { ok: true, svg: g.svg, page: { w: g.w, h: g.h } } : { ok: false, reason: R.figureWords('no-data', tr) };
    },
    section(id, c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'results') {
        const t = tableData(x, tr), tables = [{ columns: t.head, rows: t.rows }];
        if (!x.held) tables.push({ columns: [tr('Term'), tr('df'), tr('LR χ²'), tr('P')], rows: rowsOf(x.pr).map(r => [x.term(r.term), String(r.df), num(r.value, 2), kit.fmtCell(r.p)]) });
        return { id: 'results', heading: tr('Results'), tables, paragraphs: [words(x, { tr }).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: x.held ? [] : [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: legendOf(x, tr) };
      if (id === 'robust') {
        const t2 = checks(x, tr).find(q => q.id === 'type2');
        return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows: [row(t2 ? t2.label : kit.withUnit(x.m), t2 ? t2.text : tr('None were run.'))] };
      }
      if (id === 'effect') {
        const rows = x.cons.map(q => row(tr('{r}, {a} against {b}', { r: x.K.ratio, a: q.of[0], b: q.of[1] }) + (atWords(x, q, tr) ? ' ' + atWords(x, q, tr) : ''), hasCi(q) ? `${ratio(q.estimate)} (${tr('95% CI {r}', { r: ci(q, tr) })})` : `${ratio(q.estimate)} (${tr('estimate only')})`));
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      return null;
    },
  };

  R.register({ id: 'factormodels', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, planWords, planCompares, planCount, plannedAs, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);

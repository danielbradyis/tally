// Equivalence and the 2 x 2 crossover checks (job stats-g4-s1, 10 Dec 2026; rows 4.1, 4.3 and 4.4 of docs/STATS-PROGRESS.md):
//   tost, logtost              equivalence of two groups by two one-sided tests (Schuirmann 1987; engine/results/tost.mjs, design two_groups,
//                              Welch's t). The margins are typed on the "You chose" page, in the data's units (tost) or as ratios of geometric
//                              means (logtost), and kept on the plan's choice as equivLower, equivUpper or equivRatioLower, equivRatioUpper;
//                              never a default. The one-sided level is the plan's (0.05: the 90% CI).
//   average_bioequivalence     the 2 x 2 crossover on natural logs (paired.mjs xover through engine/results/abe.mjs): the 90% CI of the ratio of
//                              geometric means, test over reference, against 80% to 125% (FDA 2001; EMA 2010). The reference is picked on the
//                              "You chose" page (equivReference), the first condition until then.
//   washout_check              Grizzle's carry-over check (engine/results/washout.mjs), shown as a check with its caution; it never switches
//                              the analysis (Freeman 1989; Senn 2002).
// The hand-over (handover.js DOORS tost, logtost; pairedFamily for the two crossover ids) gives the input; numbers come only from the engine.
// Each test is picked from the list only (listOnly). The report is the family's own (reportDoc). MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const NB = ' ';
  const TOST = ['tost', 'logtost'], TURN = ['average_bioequivalence', 'washout_check'];
  const TESTS = {
    tost: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    logtost: { input: { kind: 'groups', groups: 2 }, extra: [], report: true },
    average_bioequivalence: { input: { kind: 'paired' }, extra: [], report: true },
    washout_check: { input: { kind: 'paired' }, extra: [], report: true },
  };
  const NAMES = { tost: 'Equivalence test (two one-sided tests)', logtost: 'Equivalence test on log values (two one-sided tests)',
    average_bioequivalence: 'Average bioequivalence', washout_check: 'Carry-over check of a 2 × 2 crossover' };
  const ANALYSIS = { tost: 'tost', logtost: 'tost', average_bioequivalence: 'average_bioequivalence', washout_check: 'washout_check' };
  /* the fields typed on the "You chose" page (kept by project.js cleanPicks with their types) */
  const KEYS = { tost: ['equivLower', 'equivUpper'], logtost: ['equivRatioLower', 'equivRatioUpper'] };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const typed = v => String(Number(v.toPrecision(6))).replace('-', '−');   /* a margin as it was typed, never rounded to the data's places */
  /* a P in a sentence to 2 significant figures, "< 0.001" below that (registry P.eq, as the Result page's other check lines) */
  const pEq = t => (t ? R.P.eq(t.p, t.shown, t.belowFloor) : 'P = not known');
  const lvOf = pr => Math.round(100 * ((pr.effect && pr.effect.level) || 0.9));
  const pc = v => v.toFixed(2);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {};
    const opt = TOST.includes(id) ? { margins: o.margins, alpha: o.alpha } : { first: o.first };
    const primary = await call(A, id, input, opt);
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_equivalence' }, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (input.length !== 2) return 'test_does_not_fit_the_groups';
    return TURN.includes(id) && input[0].values.length !== input[1].values.length ? 'unequal_lengths' : null;
  };
  /* the crossover ids keep the order each one had the conditions (as families/crossover.js), for the report's counts by order */
  function input(b) {
    if (!TURN.includes(b.id)) return { groups: b.input, missing: b.missing || b.input.map(g => ({ name: g.name, count: 0 })) };
    const o = b.options || {}, order = Array.isArray(o.first) ? o.first.map(f => (f === 1 ? [1, 0] : [0, 1])) : null;
    return { groups: b.input.map(g => Object.assign({ name: g.name, values: g.values.slice() }, order ? { order } : {})), missing: b.missing || b.input.map(g => ({ name: g.name, count: 0 })) };
  }
  /* picked from the list only; the plan's own rule says yes to the choice as picked (two groups or two conditions in turn, nothing added) */
  const plans = (c, g) => {
    const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    const base = k === 2 && (!g.length || g.length === 2) && !c.slope && !c.start && !blocks && !c.sexWithin && !c.reps && !c.mixed && !c.family;
    if (TOST.includes(c.id)) return base && (!c.summary || c.summary === 'mean') && !c.period && !c.inTurn && !!c.log === (c.id === 'logtost');
    return base && !c.summary && !c.log;
  };
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => ({ tost: tr("Two one-sided tests of equivalence with Welch's t, against the margins you enter"),
    logtost: tr("Two one-sided tests of equivalence on log values with Welch's t, the ratio of geometric means against the ratio margins you enter"),
    average_bioequivalence: tr('Average bioequivalence: the 90% CI of the ratio of geometric means from the 2 × 2 crossover, against 80% to 125%'),
    washout_check: tr("Grizzle's carry-over check of a 2 × 2 crossover, two-sided") })[id] || '';
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'washout_check' ? { level: tr('Significance level {a}, one check', { a: alpha }), comparisons: tr('One check') }
    : id === 'average_bioequivalence' ? { level: tr('Two one-sided tests, each at 0.05 (the 90% CI)'), comparisons: tr('One equivalence test') }
      : { level: tr('Two one-sided tests, each at {a}', { a: alpha }), comparisons: tr('One equivalence test') });
  const perUnit = id => (TURN.includes(id) ? 2 : 1);
  /* the margins typed on the "You chose" page: without them that page shows its form, not a refusal */
  const asks = code => code === 'no_margins';
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === ANALYSIS[an.id];
  /* the one-sided level of the two one-sided tests: the plan's (0.05 when it has none) */
  const buildOptions = p => { const a = p && p.plan && p.plan.answers; return { alpha: a && fin(a.alpha) && a.alpha > 0 && a.alpha < 0.5 ? a.alpha : 0.05 }; };

  /* ---------------- the "You chose" page ---------------- */
  /* the plan's choice, and the fields typed with no plan's choice to keep them (result.js picksOf); the plan's choice wins */
  const choiceOf = (W, id) => { try { const p = W.TallyProjects && W.TallyProjects.project(), f = p && p.plan && p.plan.answers && p.plan.answers.flow, Rs = W.TallyResult;
    return Object.assign({}, Rs && Rs.picksOf && id ? Rs.picksOf(p, id) : {}, (f && f.choice) || {}); } catch (e) { return {}; } };
  /* what is wrong with the margins, by box: null when both are in and lie either side of no difference (0, or a ratio of 1) */
  function marginState(id, c) {
    const [kL, kU] = KEYS[id], lg = id === 'logtost', lo = fin(c[kL]) ? c[kL] : null, hi = fin(c[kU]) ? c[kU] : null;
    const order = lo !== null && hi !== null && !(lg ? lo > 0 && lo < 1 && hi > 1 : lo < 0 && hi > 0);
    return { lo, hi, kL, kU, lg, order, ready: lo !== null && hi !== null && !order };
  }
  function screen(d, an, { tr, trn, PL, el, list, root: W }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), s = PL().subj({}), k = d.order.length;
    const out = d.rows.filter(r => r.mark).length, numeric = live.length > 0 && live.every(r => NUMERIC.test(r.value)), positive = numeric && live.every(r => Number(r.value) > 0);
    const heads = [tr('Columns'), TURN.includes(id) ? tr('Conditions') : tr('Groups'), TURN.includes(id) ? tr('{u} under each', { u: cap(s.many) }) : tr('{u} in each', { u: cap(s.many) }), tr('Left out')];
    const cells = [`${d.groupCol}, ${d.measureCol}`, d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))), out ? trn(out, '1 left out', '{n} left out') : tr('None')];
    const kOk = [k === 2, k === 2 ? (TURN.includes(id) ? tr('Two conditions') : tr('Two groups')) : tr('{n} groups', { n: k })];
    if (id === 'washout_check') return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, checks: [[true, tr('One value per {one} under each condition', { one: s.one })], kOk, [numeric, tr('Numeric values')]] };
    const c = choiceOf(W, id);
    if (id === 'average_bioequivalence') {
      const ref = d.order.includes(c.equivReference) ? c.equivReference : d.order[0];
      /* the reference: the ratio is the other condition over it; one box on its own line */
      const more = save => el('div', { 'data-equiv': '1' }, el('p', {}, el('label', {}, el('span', { text: tr('Reference') }), ' ',
        el('select', { 'aria-label': tr('Reference'), 'data-field': 'equivReference', onchange: e => save({ equivReference: e.currentTarget.value || null }) },
          d.order.map(n => el('option', { value: n, text: n, selected: n === ref ? true : null }))))));
      return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more,
        checks: [[true, tr('One value per {one} under each condition', { one: s.one })], kOk, [numeric, tr('Numeric values')], [positive, tr('Every value above zero')]] };
    }
    /* tost, logtost: the two margins, each box on its own line, label over the box. A box still empty, or a pair that does not lie either side of
       no difference, is marked invalid and names its check row (aria-invalid, aria-describedby); result.js makes a row that turns bad an alert */
    const M = marginState(id, c), [A, B] = d.order, u = d.unitShort ? ' (' + d.unitShort + ')' : '';
    const what = M.lg ? tr('ratio {b} / {a}', { a: A || '', b: B || '' }) : tr('{b} − {a}', { a: A || '', b: B || '' }) + u;
    const rowId = { lo: 'eq-chk-lower', hi: 'eq-chk-upper', order: 'eq-chk-order' };
    const bad = which => (M[which] === null ? rowId[which] : M.order ? rowId.order : null);
    const box = (save, which, key, label) => el('p', {}, el('label', {}, el('span', { text: label }), ' ',
      el('input', { type: 'number', step: 'any', ...(M.lg ? { min: '0' } : {}), value: M[which] === null ? '' : String(M[which]), 'aria-label': label, 'data-field': key,
        'aria-invalid': bad(which) ? 'true' : null, 'aria-describedby': bad(which),
        onchange: e => { const t = e.currentTarget.value, v = Number(t); save({ [key]: t !== '' && Number.isFinite(v) && (!M.lg || v > 0) ? v : null }); } })));
    const more = save => el('div', { 'data-equiv': '1' }, box(save, 'lo', M.kL, tr('Lower margin, {w}', { w: what })), box(save, 'hi', M.kU, tr('Upper margin, {w}', { w: what })));
    const checks = [kOk, [numeric, tr('Numeric values')]].concat(M.lg ? [[positive, tr('Every value above zero')]] : [])
      .concat([[M.lo !== null, M.lo !== null ? tr('Lower margin: {v}', { v: typed(M.lo) }) : tr('Lower margin: enter it'), rowId.lo],
        [M.hi !== null, M.hi !== null ? tr('Upper margin: {v}', { v: typed(M.hi) }) : tr('Upper margin: enter it'), rowId.hi]])
      /* said only once both are in: before that it is a cross for nothing done wrong */
      .concat(M.lo !== null && M.hi !== null ? [[!M.order, !M.order ? (M.lg ? tr('Ratio margins either side of 1, the lower above 0') : tr('Margins either side of 0'))
        /* crossed: how to put it right (review round 1) */
        : M.lg ? tr('The lower ratio margin must be between 0 and 1 and the upper above 1.') : tr('The lower margin must be below 0 and the upper margin above 0.'), rowId.order]] : []);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, checks, ready: M.ready };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data;
    /* the groups as the Result page keeps them (result.js data.groups: the adapter's input, group 1 first) */
    return facts(Rs.primary.test, Rs.primary.result, D.groups || (Rs.input && Rs.input.groups) || [], D.measure, D.unitShort || '', D.groupCol || '', Math.min(3, Math.max(1, D.decimals || 0)),
      (Rs.planned && Rs.planned.alpha) || 0.05, kit.PL().subj(p.plan.answers));
  }
  function facts(T, pr, groups, measure, u, groupCol, dd, alpha, s) {
    const names = groups.map(g => g.name), [nT, nR] = pr && pr.counts && Array.isArray(pr.counts.byOrder) ? pr.counts.byOrder : pr && Array.isArray(pr.byOrder) ? pr.byOrder : [0, 0];
    return { T, pr, g: groups, names, a: names[0], b: names[1], m: measure, u, ut: u ? (u === '%' ? '%' : NB + u) : '', groupCol, dd, alpha, s,
      /* n per stratum: in each group (tost), or with each condition first (the crossovers; byOrder is [the second condition first, the first first]) */
      n1: TURN.includes(T) ? nR : groups[0] ? groups[0].values.length : 0, n2: TURN.includes(T) ? nT : groups[1] ? groups[1].values.length : 0 };
  }

  /* ---------------- the words, one sentence for the page and the report ---------------- */
  /* the engine's words for the two one-sided tests: "equivalent within the margins", "not shown to be equivalent within the margins"; never
     "no difference", "the same" or "equal" (tost.mjs) */
  function words(x, tr, f) {
    const { pr, T, a, b, ut } = x, m = cap(x.m);
    if (TOST.includes(T)) {
      const e = pr.effect || {}, ok = pr.decision === 'equivalent', lg = T === 'logtost';
      const mg = pr.margins ? { lo: typed(pr.margins.lower), hi: typed(pr.margins.upper) } : { lo: tr('not set'), hi: tr('not set') };
      const ciArr = Array.isArray(e.ci) ? e.ci : [NaN, NaN];
      const v = { m, a, b, ut, lv: lvOf(pr), pp: pEq(pr.test), d: f(e.estimate, lg ? 2 : x.dd), l: f(ciArr[0], lg ? 2 : x.dd), h: f(ciArr[1], lg ? 2 : x.dd), ...mg };
      const lead = lg ? (ok ? tr('{m} was equivalent in {a} and {b} within the ratio margins {lo} to {hi}', v) : tr('{m} was not shown to be equivalent in {a} and {b} within the ratio margins {lo} to {hi}', v))
        : (ok ? tr('{m} was equivalent in {a} and {b} within the margins {lo} to {hi}{ut}', v) : tr('{m} was not shown to be equivalent in {a} and {b} within the margins {lo} to {hi}{ut}', v));
      return { lead, sci: lg ? tr('(ratio of geometric means, {b} over {a}: {d}, {lv}% CI {l} to {h}; two one-sided tests, {pp})', v) : tr('(mean difference, {b} minus {a}: {d}{ut}, {lv}% CI {l} to {h}{ut}; two one-sided tests, {pp})', v) };
    }
    if (T === 'average_bioequivalence') {
      const P = pr.percent, v = { m, r: a, t: b, x: pc(P.ratio), l: pc(P.ci[0]), h: pc(P.ci[1]), lo: pc(P.limits[0]), hi: pc(P.limits[1]) };
      /* the criterion is the 90% CI (review round 1); its numbers are said once, in the line after */
      return { lead: pr.decision === 'bioequivalent' ? tr('{m}: the 90% CI of the ratio of geometric means, {t} over {r}, lay within {lo}% to {hi}%, so average bioequivalence was shown', v)
        : tr('{m}: the 90% CI of the ratio of geometric means, {t} over {r}, did not lie within {lo}% to {hi}%, so average bioequivalence was not shown', v),
        sci: tr('(ratio {x}%, 90% CI {l}% to {h}%)', v) };
    }
    /* washout_check: the carry-over estimate, then its caution, one plain sentence */
    const c = pr.carryOver, sig = c.p < x.alpha, v = { m, r: a, t: b, ut, d: f(c.estimate, x.dd), l: f(c.ci[0], x.dd), h: f(c.ci[1], x.dd), lv: Math.round(100 * (pr.level || 0.95)), pp: pEq(c), one: x.s.one };
    return { lead: sig ? tr("{m}: each {one}'s total of both periods differed between the two orders, a possible sign of carry-over", v) : tr('{m}: the totals of both periods did not differ significantly between the two orders', v),
      sci: tr('(difference, {t} first minus {r} first: {d}{ut}, {lv}% CI {l} to {h}{ut}; {pp})', v) };
  }
  /* said once on the Result page and once in the Report's Results (review round 1); Methods cites Freeman (1989) and Senn (2002) */
  const CAUTION = 'This check has little power and does not choose the analysis.';
  const sentence = (x, tr, f) => { const w = words(x, tr, f); return R.sciLine(w.lead, w.sci) + (x.T === 'washout_check' ? ' ' + tr(CAUTION) : ''); };

  /* the shape check of the engine, in words */
  const swP = p => (p < 0.001 ? `P${NB}<${NB}0.001` : `P${NB}=${NB}${p.toFixed(2)}`);
  function shapeOf(pr, tr) {
    const sw = ((pr && pr.checks) || []).find(c => c && (c.id === 'residual_shape' || c.id === 'period_difference_shape'));
    if (!sw) return null;
    if (sw.outcome === 'not_run') return null;
    if (sw.outcome === 'not_computable' || !fin(sw.value)) return tr('could not be checked');
    return sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp})', { w: sw.value.toFixed(2), pp: swP(sw.p) })
      : tr('not consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp})', { w: sw.value.toFixed(2), pp: swP(sw.p) });
  }
  /* the check lines of the Result page and the report: the shape, and for the crossovers the orders (n per order) and carry-over */
  /* the count by order is not a check: it is in the legend and Methods (review round 1) */
  const tooFew = pr => ((pr && pr.checks) || []).some(c => c && (c.id === 'residual_shape' || c.id === 'period_difference_shape') && c.outcome === 'not_run');
  function checkLines(x, tr) {
    const out = [], sh = x.T === 'washout_check' ? null : shapeOf(x.pr, tr);
    if (sh) out.push([x.T === 'logtost' ? tr('Normality of the log values') : x.T === 'average_bioequivalence' ? tr('Normality of the period differences of the log values') : tr('Normality'), sh]);
    else if (x.T !== 'washout_check' && tooFew(x.pr)) out.push([tr('Normality'), tr('too few values to judge')]);
    if (x.T === 'average_bioequivalence') out.push([tr('Carry-over'), tr('assumed gone before the next period; not tested')]);
    return out;
  }

  /* ---------------- the table ---------------- */
  function tableOf(x, tr, f) {
    const un = x.u ? ' (' + x.u + ')' : '', gs = x.pr.groups || [], first = x.groupCol || (TURN.includes(x.T) ? tr('Condition') : tr('Group'));
    const lg = x.T === 'logtost' || x.T === 'average_bioequivalence';
    const head = [first, 'n'].concat(lg ? [tr('Geometric mean{u}', { u: un })] : [tr('Mean{u}', { u: un }), tr('SD{u}', { u: un })]);
    /* the washout check's engine result has no per-condition summary: the mean and SD of the values as typed, sample SD (n - 1) */
    const own = v => { const n = v.length, m = n ? v.reduce((a, b) => a + b, 0) / n : NaN; return { n, mean: m, sd: n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) : NaN }; };
    return { head, rows: x.names.map((n, i) => { const g = gs[i] || (x.T === 'washout_check' && x.g[i] ? own(x.g[i].values) : {}); return [n, String(g.n || (x.g[i] ? x.g[i].values.length : 0))].concat(lg ? [f(g.geometricMean, x.dd)] : [f(g.mean, x.dd), f(g.sd, x.dd)]); }) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: the estimate and its interval against the margins (or 0 for the carry-over check) ---------------- */
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const INK = '#1d2b3a', BAND = '#dce6f0', DOT = '#0072B2';
  function figData(x, f) {
    const pr = x.pr;
    /* the ticks are the margins and the line of no difference, written as the text writes the margins (typed, true minus; review round 1) */
    if (TOST.includes(x.T)) { const lg = x.T === 'logtost'; return { est: pr.effect.estimate, ci: pr.effect.ci, band: [pr.margins.lower, pr.margins.upper], ref: lg ? 1 : 0, log: lg, fmt: typed }; }
    if (x.T === 'average_bioequivalence') return { est: pr.ratio, ci: pr.ci, band: [pr.limits.lower, pr.limits.upper], ref: 1, log: true, fmt: v => pc(100 * v) + '%' };
    return { est: pr.carryOver.estimate, ci: pr.carryOver.ci, band: null, ref: 0, log: false, fmt: v => f(v, x.dd) };
  }
  function ivSvg(F, xTitle, sized) {
    const T = F.log ? Math.log : v => v, pts = [F.est, F.ci[0], F.ci[1], F.ref].concat(F.band || []).filter(fin).map(T);
    if (pts.length < 4) return null;
    let lo = Math.min(...pts), hi = Math.max(...pts); const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    /* text at 15 user units: 12.6 px or more where the figure is drawn 370 px wide (review round 1: tick labels at least 11 px) */
    const W = 440, H = 156, L = 32, Rr = 32, Y = 62, X = v => L + (W - L - Rr) * (T(v) - lo) / (hi - lo);
    const TX = (x, y, t, o) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="15" fill="${INK}"${o || ''}>${esc(t)}</text>`;
    let s = '';
    if (F.band) s += `<rect x="${X(F.band[0]).toFixed(1)}" y="20" width="${(X(F.band[1]) - X(F.band[0])).toFixed(1)}" height="${Y + 22 - 20}" fill="${BAND}"/>`
      + F.band.map(v => `<line x1="${X(v).toFixed(1)}" y1="20" x2="${X(v).toFixed(1)}" y2="${Y + 22}" stroke="${INK}" stroke-dasharray="4 3"/>`).join('');
    s += `<line x1="${X(F.ref).toFixed(1)}" y1="20" x2="${X(F.ref).toFixed(1)}" y2="${Y + 22}" stroke="#7a8794"/>`;
    s += `<line x1="${L}" y1="${Y + 22}" x2="${W - Rr}" y2="${Y + 22}" stroke="${INK}" stroke-width="1.2"/>`;
    const ticks = [F.ref].concat(F.band || []);
    for (const v of ticks) s += `<line x1="${X(v).toFixed(1)}" y1="${Y + 22}" x2="${X(v).toFixed(1)}" y2="${Y + 27}" stroke="${INK}"/>` + TX(X(v), Y + 43, F.fmt(v), ' text-anchor="middle"');
    const [a, b] = F.ci.map(X);
    s += `<line x1="${a.toFixed(1)}" y1="${Y}" x2="${b.toFixed(1)}" y2="${Y}" stroke="${INK}" stroke-width="2"/>`
      + [a, b].map(q => `<line x1="${q.toFixed(1)}" y1="${Y - 7}" x2="${q.toFixed(1)}" y2="${Y + 7}" stroke="${INK}" stroke-width="2"/>`).join('')
      + `<circle cx="${X(F.est).toFixed(1)}" cy="${Y}" r="5.5" fill="${DOT}"/>`;
    s += TX(W / 2, H - 10, xTitle, ' text-anchor="middle"');
    const wMm = Math.round(W * 25.4 / 96 * 10) / 10, hMm = Math.round(H * 25.4 / 96 * 10) / 10;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg"${sized ? ` width="${wMm}mm" height="${hMm}mm"` : ''} viewBox="0 0 ${W} ${H}" font-family="Lexend,sans-serif" role="img">${s}</svg>`, w: wMm, h: hMm };
  }
  /* the axis title: what is on it, with its unit or scale, once */
  function axisOf(x, tr) {
    const un = x.u ? ' (' + x.u + ')' : '';
    if (x.T === 'tost') return tr('{b} − {a}{u}', { a: x.a, b: x.b, u: un });
    if (x.T === 'logtost') return tr('Ratio {b} / {a}, log scale', { a: x.a, b: x.b });
    if (x.T === 'average_bioequivalence') return tr('Ratio {t} / {r} (%), log scale', { r: x.a, t: x.b });
    return tr('Total, {t} first − {r} first{u}', { r: x.a, t: x.b, u: un });
  }
  /* the legend: n per group or per order; the band said once */
  /* "n = " kept on one line: non-breaking spaces either side of = */
  const nbN = t => String(t).replace(/\(n = /g, '(n' + NB + '=' + NB);
  function capOf(x, tr) { return nbN(capOf0(x, tr)); }
  function capOf0(x, tr) {
    const v = { y: x.m + (x.u ? ' (' + x.u + ')' : ''), a: x.a, b: x.b, r: x.a, t: x.b, n1: x.n1, n2: x.n2, many: x.s.many, lv: TOST.includes(x.T) ? lvOf(x.pr) : 95 };
    if (TOST.includes(x.T)) return x.T === 'logtost' ? tr('Ratio of geometric means of {y}, {b} over {a}, with its {lv}% CI (n = {n1} {many} in {a}, {n2} in {b}). Shaded: the equivalence margins.', v)
      : tr('Difference in {y}, {b} minus {a}, with its {lv}% CI (n = {n1} {many} in {a}, {n2} in {b}). Shaded: the equivalence margins.', v);
    if (x.T === 'average_bioequivalence') return tr('Ratio of geometric means of {y}, {t} over {r}, with its 90% CI (n = {n1} {many} with {r} first, {n2} with {t} first). Shaded: 80% to 125%.', v);
    return tr("Difference in each {one}'s total of both periods of {y}, {t} first minus {r} first, with its 95% CI (n = {n1} {many} with {r} first, {n2} with {t} first).", Object.assign({ one: x.s.one }, v));
  }
  function figure(x, kit) {
    const { el, tr } = kit, g = ivSvg(figData(x, kit.f), axisOf(x, tr), false);
    if (!g) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: g.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)));
  }

  /* ---------------- the Result page and All the details ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit), ck = checkLines(x, tr);
    return { words: [R.P.main(sentence(x, tr, f))], table: el('div', {}, tableEl(el, tableOf(x, tr, f)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null,
      ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c[0] + ': ' }), c[1] + '.'))) : null), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit), { pr, T, dd, ut, a, b } = x, rows = [], est = [];
    rows.push([tr('Test'), planWords(T, {}, tr)]);
    if (TOST.includes(T)) {
      const lg = T === 'logtost', t = pr.test, dfx = f(t.df, 2), e = pr.effect, d = lg ? 2 : dd;
      rows.push([lg ? tr('Ratio margins') : tr('Margins'), `${typed(pr.margins.lower)} ${tr('to')} ${typed(pr.margins.upper)}${lg ? '' : ut}`],
        [tr('Lower test'), `t(${dfx}) = ${f(t.lower.value, 2)}, P = ${R.P.text(t.lower.p, t.lower.shown, t.lower.belowFloor)}`],
        [tr('Upper test'), `t(${dfx}) = ${f(t.upper.value, 2)}, P = ${R.P.text(t.upper.p, t.upper.shown, t.upper.belowFloor)}`],
        [tr('P value (the larger of the two)'), R.P.text(t.p, t.shown, t.belowFloor)], [tr('Significance level of each test'), String(t.alpha)]);
      est.push([lg ? tr('Ratio of geometric means, {b} / {a}', { a, b }) : R.noEmpty(tr('{b} − {a} ({u})', { a, b, u: x.u })), `${f(e.estimate, d)}, ${lvOf(pr)}% CI ${f(e.ci[0], d)} ${tr('to')} ${f(e.ci[1], d)}`]);
    } else if (T === 'average_bioequivalence') {
      const P = pr.percent, ct = pr.crossover.test;
      rows.push([tr('Limits'), `${pc(P.limits[0])}% ${tr('to')} ${pc(P.limits[1])}%`], [tr('Scale'), tr('natural logs; the ratio of geometric means')], [tr('Model'), tr('the {one}, the period and the condition', { one: x.s.one })]);
      est.push([tr('Ratio {t} / {r}', { r: a, t: b }), `${pc(P.ratio)}%, 90% CI ${pc(P.ci[0])}% ${tr('to')} ${pc(P.ci[1])}%`],
        [tr('Within-{one} coefficient of variation', { one: x.s.one }), f(100 * pr.withinUnit.cv, 1) + '%'],
        [tr('Period effect, second minus first (log scale)'), f(pr.period.estimate, 3)],
        [tr('Difference between the conditions'), `t(${ct.df}) = ${f(ct.value, 2)}, P = ${R.P.text(ct.p, ct.shown, ct.belowFloor)}`]);
    } else {
      const c = pr.carryOver, q = pr.periodOne, E = pr.efficiency;
      rows.push([tr('Statistic'), `t(${c.df}) = ${f(c.t, 2)}`], [tr('P value'), R.P.text(c.p, null, false)]);
      est.push([R.noEmpty(tr('Carry-over, total {t} first − {r} first ({u})', { r: a, t: b, u: x.u })), `${f(c.estimate, dd)}, 95% CI ${f(c.ci[0], dd)} ${tr('to')} ${f(c.ci[1], dd)}`]);
      if (q) est.push([R.noEmpty(tr('First period alone, {t} − {r} ({u})', { r: a, t: b, u: x.u })), `${f(q.estimate, dd)}, 95% CI ${f(q.ci[0], dd)} ${tr('to')} ${f(q.ci[1], dd)}; t(${q.df}) = ${f(q.t, 2)}, P = ${R.P.text(q.p, null, false)}`]);
      est.push([tr('First period alone: {many} needed for the same precision', { many: x.s.many }), tr('about {x} times as many', { x: f(E.unitsMultiplier, 1) })]);
    }
    if (p.result.planned && !TOST.includes(T)) rows.push([tr('Significance level'), String(p.result.planned.alpha)]);
    return { data: [el('h3', { text: tr('Descriptives') }), tableEl(el, tableOf(x, tr, f))], test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(est)] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    const x = facts(c.test, pr, r.input.groups, m.name, m.unit || '', '', Math.min(3, Math.max(1, kit.dp(m))), c.alpha || 0.05, { one: c.one, many: c.many });
    x.mm = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const fix = kit => (v, d) => kit.fixed(v, d).replace('-', '−');
  const TESTROW = {
    tost: "Two one-sided tests of equivalence (Schuirmann 1987) with Welch's t, of {b} minus {a} against the margins {lo} to {hi}{ut}; equivalence is shown when the {lv}% CI lies inside the margins, which matches each test at α = {al}",
    logtost: "Two one-sided tests of equivalence (Schuirmann 1987) with Welch's t on natural-log values, of the ratio of geometric means, {b} over {a}, against the ratio margins {lo} to {hi}; equivalence is shown when the {lv}% CI lies inside the margins, which matches each test at α = {al}",
    average_bioequivalence: 'Average bioequivalence: the 2 × 2 crossover model with the {one}, the period and the condition on natural-log values (Hills and Armitage 1979); the 90% CI of the ratio of geometric means, {t} over {r}, held against {lo}% to {hi}% (FDA 2001; EMA 2010), which matches two one-sided tests at α = 0.05',
    washout_check: "Grizzle's carry-over check (Grizzle 1965): each {one}'s total of both periods compared between the two orders by a two-sample t-test, two-sided (Freeman 1989; Senn 2002)",
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableOf(x, tr, f);
      const body = [sentence(x, tr, f), x.left ? tr('{k} {many} were left out because a value was missing.', { k: x.left, many: c.many }) : ''].filter(Boolean).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.bound(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pl = c.plan || {};
      const v = { n: x.n1 + x.n2 + x.left, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: (c.data && c.data.ids) || '', a: x.a, b: x.b, n1: x.n1, n2: x.n2, m: x.mm.name };
      const who = pl.latin && v.ids ? '{n} {who} ({latin}; {ids}) ' : pl.latin ? '{n} {who} ({latin}) ' : v.ids ? '{n} {who} ({ids}) ' : '{n} {who} ';
      return TURN.includes(x.T) ? rich(who + 'each had both conditions ({a} and {b}) in turn, in an order drawn by lot: {n1} had {a} first and {n2} had {b} first. {m} was measured in each period.', v)
        : rich(who + 'were studied in two groups, {a} ({n1}) and {b} ({n2}). {m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), n = x.n1 + x.n2;
      return x.left ? tr('{used} of {all} {many} had every value and were used; the others are described in the supplementary information.', { used: n, all: n + x.left, many: c.many }) : tr('All {n} {many} had every value and were used.', { n, many: c.many });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    /* one noun on the page and in the Report (review round 1): with no unit in the plan the page says "subject" (plan.js subj), so the Report does too,
       never "unit"; a plan's own word is kept (report-writer.js reads { one, many } only when both are given) */
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), pr = x.pr, m = c.measures[0] ? kit.inText(c.measures[0]) : tr('the measurement');
      if (TOST.includes(x.T)) {
        const lo = pr.margins ? typed(pr.margins.lower) : tr('not set'), hi = pr.margins ? typed(pr.margins.upper) : tr('not set');
        return x.T === 'logtost'
          ? tr('Whether the ratio of {m} ({b} over {a}) lies within the equivalence margins ({lo} to {hi})', { m, a: x.a, b: x.b, lo, hi })
          : tr('Whether the difference in {m} ({b} minus {a}) lies within the equivalence margins ({lo} to {hi}{ut})', { m, a: x.a, b: x.b, lo, hi, ut: x.ut });
      }
      if (x.T === 'average_bioequivalence') return tr('Whether {b} and {a} are bioequivalent in {m}', { m, a: x.a, b: x.b });
      return tr('Whether there is a carry-over effect between sequences in {m}', { m });
    },
    testRow(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), pr = x.pr;
      const v = { a: x.a, b: x.b, r: x.a, t: x.b, ut: x.ut, one: c.one, lv: TOST.includes(x.T) ? lvOf(pr) : 90, al: TOST.includes(x.T) && pr.test && pr.test.alpha != null ? pr.test.alpha : 0.05,
        lo: TOST.includes(x.T) ? (pr.margins ? typed(pr.margins.lower) : tr('not set')) : x.T === 'average_bioequivalence' && pr.percent ? pc(pr.percent.limits[0]) : '', hi: TOST.includes(x.T) ? (pr.margins ? typed(pr.margins.upper) : tr('not set')) : x.T === 'average_bioequivalence' && pr.percent ? pc(pr.percent.limits[1]) : '' };
      return tr(TESTROW[x.T], v);
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      const ind = x.T === 'washout_check' ? row(tr('Pairing'), tr("Each {one}'s total of both periods, compared between the two orders", { one: c.one }))
        : TURN.includes(x.T) ? row(tr('Pairing'), tr('Each {one} had both conditions in turn, and the analysis compares each {one} with itself, with the period as a term', { one: c.one }))
        : row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone; the {one} is the unit', { one: c.one, kept: c.kept }) : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value', { many: c.many, one: c.one }));
      return [ind].concat(checkLines(x, tr).map(([k, v]) => row(k, cap(v))));
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), f = fix(kit), pr = x.pr;
      if (TOST.includes(x.T)) { const lg = x.T === 'logtost', e = pr.effect, d = lg ? 2 : x.dd;
        if (!e || !Array.isArray(e.ci)) return [row(lg ? tr('Ratio of geometric means') : tr('Difference'), tr('Not known'))];
        return [row(lg ? tr('Ratio of geometric means') : tr('Difference'), tr('{w}: {d}{u} ({lv}% CI {l} to {h}{u})', { w: lg ? tr('{b} over {a}', { a: x.a, b: x.b }) : tr('mean difference, {b} minus {a}', { a: x.a, b: x.b }), d: f(e.estimate, d), l: f(e.ci[0], d), h: f(e.ci[1], d), u: lg ? '' : x.ut, lv: lvOf(pr) }))]; }
      if (x.T === 'average_bioequivalence') return [row(tr('Ratio of geometric means'), tr('{t} over {r}: {x}% (90% CI {l}% to {h}%). Within-{one} coefficient of variation {cv}%', { r: x.a, t: x.b, x: pc(pr.percent.ratio), l: pc(pr.percent.ci[0]), h: pc(pr.percent.ci[1]), one: c.one, cv: f(100 * pr.withinUnit.cv, 1) }))];
      const q = pr.carryOver;
      return [row(tr('Carry-over'), tr('{t} first minus {r} first, total of both periods: {d}{u} (95% CI {l} to {h}{u})', { r: x.a, t: x.b, d: f(q.estimate, x.dd), l: f(q.ci[0], x.dd), h: f(q.ci[1], x.dd), u: x.ut }))];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(r.primary.test, pr, r.input.groups, m.name, m.unit || '', '', 2, 0.05, { one: (inp.plan.unit || {}).one || '', many: (inp.plan.unit || {}).many || '' });
      const g = ivSvg(figData(x, (v, d) => v.toFixed(d).replace('-', '−')), axisOf(x, tr), true);
      return g ? { ok: true, svg: g.svg, page: { w: g.w, h: g.h } } : { ok: false, none: true, reason: tr('no figure is drawn for this test') };
    },
  };

  const pick = ids => Object.fromEntries(Object.entries(TESTS).filter(([id]) => ids.includes(id)));
  const pickN = ids => Object.fromEntries(Object.entries(NAMES).filter(([id]) => ids.includes(id)));
  const parts = { fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, screen, reportDoc, listOnly: true };
  R.register(Object.assign({ id: 'equivalence', tests: pick(TOST), names: pickN(TOST), asks, buildOptions }, parts));
  R.register(Object.assign({ id: 'crossovercheck', tests: pick(TURN), names: pickN(TURN) }, parts));
})(typeof window !== 'undefined' ? window : globalThis);

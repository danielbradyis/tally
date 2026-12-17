// The crossover family (job dead-ends, crossover builder, 5 Dec 2026): each one had every condition, one after the other, in
// an order drawn by lot. Two conditions: `xover` (the period differences of the two orders compared by a two-sample t test,
// Hills and Armitage 1979), `logxover` (the same on log values, a ratio), `xoverrank` (Mann-Whitney on the period differences,
// Koch 1972) and `mainlandgart` (yes or no: Fisher's exact test on the ones whose answer changed, by order). Three or more:
// `crossover3` (the linear model with the individual, the period and the condition; F test, then each pair, Holm). The hand-over
// (handover.js pairedFamily) gives one list per condition, place i the same one in every list, and the order each one had them
// (options.first, options.order). Numbers come only from the engine (engine/results/paired.mjs); the Mainland-Gart figure is
// drawn here from the engine's own table. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const IV = R.interval;
  const NB = ' ';
  const TWO = ['xover', 'logxover', 'xoverrank', 'mainlandgart'];
  const TESTS = {
    xover: { input: { kind: 'paired' }, extra: [], report: true },
    logxover: { input: { kind: 'paired' }, extra: [], report: true },
    xoverrank: { input: { kind: 'paired' }, extra: [], report: true },
    mainlandgart: { input: { kind: 'paired' }, extra: [], report: true },
    crossover3: { input: { kind: 'repeated' }, extra: [], report: true },
  };
  const NAMES = { xover: 'Crossover analysis with the period as a term', logxover: 'Crossover analysis on log values with the period as a term',
    xoverrank: 'Crossover analysis on ranks with the period as a term', mainlandgart: 'Mainland-Gart test', crossover3: 'Crossover model with the individual, the period and the condition' };
  const noEmpty = R.noEmpty;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const small = v => String(Number(v.toPrecision(2)));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const ratioTxt = (f, v) => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? small(v) : f(v, 2));
  const swP = p => (p < 0.001 ? `P${NB}<${NB}0.001` : `P${NB}=${NB}${p.toFixed(2)}`);
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pHolm = q => R.P.bound(`P${NB}=${NB}${R.P.text(q.pHolm, q.pHolmShown, false)}`);
  const isLog = T => T === 'logxover';

  /* ---------------- running ---------------- */
  async function runs(A, id, input, options, unit, call) {
    /* each condition's mean with its 95% t interval, for the report's table (as families/paired.js) */
    const primary = await call(A, id, input, options), means = [];
    for (const x of input) means.push(Object.assign({ name: x.name }, await call(A, 'onesample', { name: x.name, values: x.values }, { value: 0 })));
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_crossover' }, means };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (TWO.includes(id) ? input.length !== 2 : input.length < 3) return 'test_does_not_fit_the_groups';
    return input.some(g => g.values.length !== input[0].values.length) ? 'unequal_lengths' : null;
  };
  /* what the result keeps of the hand-over's input: the conditions, each with the order every one had them (for the figure and the report) */
  function input(b) {
    const o = b.options || {}, order = Array.isArray(o.order) ? o.order : Array.isArray(o.first) ? o.first.map(f => (f === 1 ? [1, 0] : [0, 1])) : null;
    return { groups: b.input.map(g => Object.assign({ name: g.name, values: g.values.slice() }, order ? { order } : {})), missing: b.missing || b.input.map(g => ({ name: g.name, count: 0 })) };
  }
  /* the plan (plan.js): the chooser's crossover routes, one value per one under each condition, nothing added */
  const plans = (c, g) => {
    const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    if (TWO.includes(c.id)) return c.period === true && k === 2 && g.length === 2 && !c.summary && !c.start && !blocks && !c.sexWithin && !c.reps && !c.mixed && !c.family;
    /* shared holders in turn: one mean per holder and period, then the same model (job last-routes, 6 Dec 2026; two science checks) */
    return c.id === 'crossover3' && k >= 3 && (!g.length || k === g.length) && (!c.summary || c.summary === 'mean') && !c.start && !blocks && !c.sexWithin && !c.reps && !c.mixed && !c.family;
  };
  const planWords = (id, o, tr) => ({ xover: tr('Crossover analysis with the period as a term (two-sample t test on the period differences), two-sided'),
    logxover: tr('Crossover analysis on log values with the period as a term (two-sample t test on the period differences of the log values), two-sided'),
    xoverrank: tr('Crossover analysis on ranks with the period as a term (Mann-Whitney test on the period differences), two-sided'),
    mainlandgart: tr("Mainland-Gart test (Fisher's exact test on the ones whose answer changed, by order), two-sided"),
    crossover3: tr("Linear model with the individual, the period and the condition (F test for the condition), then each pair of conditions with Holm's correction, two-sided") })[id] || '';
  const planCompares = (c, g, k) => ({ control: '', pairs: c && c.id === 'crossover3' ? k * (k - 1) / 2 : 1 });
  const perUnit = (id, input) => (Array.isArray(input) && input.length ? input.length : 2);
  /* the engine ran the plan's test: its level; two-sided (the F test upper-tailed, then every pair, Holm) */
  const plannedAs = (an, pr) => {
    const t = pr && pr.test; if (!pr || !pr.ok || !t || t.alpha !== an.alpha) return false;
    if (an.id !== 'crossover3') return t.sided === 'two';
    const fam = pr.effect && pr.effect.family;
    return t.sided === 'upper' && !!fam && /^holm/.test(String(fam.adjustment)) && fam.control == null && (pr.effect.pairs || []).length === an.pairs;
  };

  /* the pages before the run: the Mainland-Gart test reads yes or no, not numbers (the other tests keep the groups' own pages) */
  function screen(d, an, { tr, trn, PL, list }) {
    if (!an || an.id !== 'mainlandgart') return null;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), s = PL().subj({}), yn = live.every(r => /^(yes|no|y|n|1|0|true|false)$/i.test(String(r.value).trim()));
    const out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    return { card: tr('Compare groups'), title: tr('Compare groups'), heads: [tr('Columns'), tr('Conditions'), tr('{u} under each', { u: cap(s.many) }), tr('Values'), tr('Left out or died')],
      cells: [`${d.groupCol}, ${d.measureCol}`, d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))), tr('Yes or no'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[true, tr('One value per {one} under each condition', { one: s.one })], [d.order.length === 2, d.order.length === 2 ? tr('Two conditions') : tr('{n} conditions', { n: d.order.length })], [yn, tr('Answers that are yes or no')]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const { PL, f } = kit, Rs = p.result, D = Rs.data, pr = Rs.primary.result, T = Rs.primary.test, u = D.unitShort, du = PL().diffUnit(D.unit);
    return { Rs, D, pr, T, log: isLog(T), dd: Math.min(3, Math.max(1, D.decimals || 0)), alpha: (Rs.planned && Rs.planned.alpha) || pr.test.alpha || 0.05,
      dt: du ? NB + du : '', u, du, B: D.order[0], A: D.order[1], f, s: PL().subj(p.plan.answers) };
  }
  /* which way the second condition lies from the first: the estimate (a ratio against 1) */
  const way = (T, e) => (e && fin(e.estimate) ? e.estimate - (T === 'logxover' || T === 'mainlandgart' ? 1 : 0) : NaN);
  /* how many had each order: byOrder [the second condition first, the first condition first] */
  const orders = pr => (pr.counts && Array.isArray(pr.counts.byOrder) ? pr.counts.byOrder : [0, 0]);

  /* the result in words */
  /* plain words (job plain-words, 6 Dec 2026): the finding, then each estimate with its interval and P, one per sentence; the model,
     its statistic, the correction, Holm and Fisher's exact test are in All the details (model()) */
  function sentence(X, tr) {
    const { pr, T, f, dd, dt, A, B } = X, t = pr.test, e = pr.effect, m = cap(X.D.measure);
    if (T === 'crossover3') {
      const sig = t.p < X.alpha, names = X.D.order;
      const lead = sig ? tr('{m} differed between the conditions ({pp}).', { m, pp: pEq(t) }) : tr('{m} did not differ significantly between the conditions ({pp}).', { m, pp: pEq(t) });
      /* each pair on one sign convention (first condition minus second, the interval the same), a direction in words only for a pair that differed */
      const pairs = (e.pairs || []).map(q => { const sg = fin(q.pHolm) ? q.pHolm < X.alpha : q.p < X.alpha, v = { m, a: names[q.of[0]], b: names[q.of[1]], d: f(q.estimate, dd) + dt, lo: f(q.ci[0], dd), hi: f(q.ci[1], dd) + dt, pp: ((e.pairs || []).length > 1 ? tr('adjusted') + ' ' : '') + pHolm(q), nb: NB };
        const head = sg && q.estimate > 0 ? tr('{m} was higher under {a} than under {b}', v) : sg && q.estimate < 0 ? tr('{m} was lower under {a} than under {b}', v) : sg ? tr('{m} differed between {b} and {a}', v) : tr('{m} did not differ significantly between {b} and {a}', v);
        return head + ' ' + tr('(mean difference, {a} minus {b}: {d}, 95%{nb}CI {lo} to {hi}, {pp}).', v); });   /* the Result page only: an adjusted P says so */
      return [R.P.bound([lead, ...pairs].join(' '))];
    }
    if (T === 'mainlandgart') {
      /* an empty cell of the changed answers gives an odds ratio of 0 or infinity, which the stored result keeps as null (JSON): said in words, with the P */
      if (!fin(e.estimate) && !e.reason) return [R.sciLine(t.p < X.alpha ? tr('{m} differed between {b} and {a}', { m, a: A, b: B }) : tr('{m} did not differ significantly between {b} and {a}', { m, a: A, b: B }),
        tr('No odds ratio can be given, because in one order every changed answer went in one direction ({pp})', { pp: pEq(t) }))];
      if (!fin(e.estimate)) return [R.sciLine(tr('{m}: too few answers changed to compare {a} with {b}', { m, a: A, b: B }),
        tr('They all changed in one order or one period, so no odds ratio can be given ({pp})', { pp: pEq(t) }))];
      const w = way(T, e), sig = t.p < X.alpha;
      const lead = sig && w > 0 ? tr('A yes for {m} was more likely under {a} than under {b}', { m: X.D.measure, a: A, b: B }) : sig && w < 0 ? tr('A yes for {m} was less likely under {a} than under {b}', { m: X.D.measure, a: A, b: B })
        : tr('{m} did not differ significantly between {b} and {a}', { m, a: A, b: B });
      const ci = Array.isArray(e.ci) ? { lo: ratioTxt(f, e.ci[0]), hi: e.ci[1] > 1e6 ? '∞' : ratioTxt(f, e.ci[1]) } : null;
      return [R.sciLine(lead, ci ? tr('(odds ratio, {a} against {b}: {d}, 95% CI {lo} to {hi}, {pp})', { a: A, b: B, d: ratioTxt(f, e.estimate), pp: pEq(t), ...ci })
        : tr('(odds ratio, {a} against {b}: {d}, {pp})', { a: A, b: B, d: ratioTxt(f, e.estimate), pp: pEq(t) }))];
    }
    const w = way(T, e), sig = t.p < X.alpha;
    const lead = sig && w > 0 ? tr('{m} was higher under {a} than under {b}', { m, a: A, b: B }) : sig && w < 0 ? tr('{m} was lower under {a} than under {b}', { m, a: A, b: B })
      : sig ? tr('{m} differed between {b} and {a}', { m, a: A, b: B }) : tr('{m} did not differ significantly between {b} and {a}', { m, a: A, b: B });
    const e95 = IV.ci95(e), ci = e95 ? { lo: f(e95[0], X.log ? 2 : dd), hi: f(e95[1], X.log ? 2 : dd) + (X.log ? '' : dt) } : null;
    const v = { a: A, b: B, pp: pEq(t), ...(ci || {}) };
    const inner = T === 'xoverrank' ? (ci ? tr('(Hodges-Lehmann shift, {a} minus {b}: {d}, 95% CI {lo} to {hi}, {pp})', { ...v, d: f(e.estimate, dd) + dt }) : tr('(Hodges-Lehmann shift, {a} minus {b}: {d}, {pp})', { ...v, d: f(e.estimate, dd) + dt }))
      : X.log ? (ci ? tr('(ratio {a} over {b}: {d}, 95% CI {lo} to {hi}, {pp})', { ...v, d: f(e.estimate, 2) }) : tr('(ratio {a} over {b}: {d}, {pp})', { ...v, d: f(e.estimate, 2) }))
        : (ci ? tr('(mean difference, {a} minus {b}: {d}, 95% CI {lo} to {hi}, {pp})', { ...v, d: f(e.estimate, dd) + dt }) : tr('(mean difference, {a} minus {b}: {d}, {pp})', { ...v, d: f(e.estimate, dd) + dt }));
    return [R.sciLine(lead, inner)];
  }
  /* the model in words for All the details (what the Result page said before plain words) */
  function model(X, tr) {
    const { pr, T } = X, t = pr.test;
    if (T === 'crossover3') {
      /* shared holders in turn: the model is on one mean per holder and period, and the holders are the n (job last-routes, 6 Dec 2026) */
      const hu = X.Rs.handover && X.Rs.handover.unit, held = hu && hu.level && hu.level !== 'one' && hu.column ? { h: String(hu.column).charAt(0).toLowerCase() + String(hu.column).slice(1), n: hu.n } : null;
      return (held ? tr('Linear model on the mean of each {h} in each period, with the {h}, the period and the condition (n{nb}={nb}{n}, each {h} one, not the {many} in it), Greenhouse-Geisser corrected', { h: held.h, n: held.n, many: X.s.many, nb: NB })
        : tr('Linear model with the individual, the period and the condition, Greenhouse-Geisser corrected')) + '; ' + tr('P values of the pairs Holm-adjusted, 95% CIs not');
    }
    if (T === 'mainlandgart') { const tb = pr.table || [[0, 0], [0, 0]], nn = tb[0][0] + tb[0][1] + tb[1][0] + tb[1][1]; return tr("Mainland-Gart test: Fisher's exact test on the {n} whose answer changed, two-sided", { n: nn }); }
    if (T === 'xoverrank') return tr('Mann-Whitney test on the period differences; Hodges-Lehmann median shift; {sides}', { sides: t.method === 'exact' ? tr('two-sided exact') : tr('two-sided') });
    return '';
  }

  /* the checks, one line each: the shape the test leans on, the carry-over it assumes, and how many had each order */
  function checkLines(X, tr) {
    const { pr, T, s } = X, ck = pr.checks || [], out = [], find = id => ck.find(c => c.id === id), [nA, nB] = orders(pr);
    const sw = find('period_difference_shape') || find('residual_shape');
    if (sw && (T === 'xover' || T === 'logxover' || T === 'crossover3')) {
      const label = T === 'crossover3' ? tr('Normality of the residuals') : X.log ? tr('Normality of the period differences of the log values') : tr('Normality of the period differences');
      out.push([label, sw.outcome === 'not_run' ? tr('not checked: {needs} or more are needed to judge it, and there are {n}', { needs: sw.needsDf ? sw.needsDf + ' ' + tr('degrees of freedom') : sw.needs, n: sw.needsDf ? sw.dfRes : sw.n })
        : sw.outcome === 'not_computable' ? tr('could not be checked') : (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp})', { w: sw.value.toFixed(2), pp: swP(sw.p) })
          : tr('not consistent with a normal distribution (Shapiro-Wilk W = {w}, {pp})', { w: sw.value.toFixed(2), pp: swP(sw.p) }))]);
    }
    const sm = find('smallest_possible_p');
    if (sm) out.push([tr('Smallest possible P'), sm.outcome === 'can_reach_alpha' ? tr('{p}, so P below {a} could be reached', { p: small(sm.value), a: X.alpha }) : tr('{p}, so P below {a} cannot be reached', { p: small(sm.value), a: X.alpha })]);
    const chg = find('changed_answers');
    if (chg) out.push([tr('Answers that changed'), chg.outcome === 'few_changed_answers' ? tr('{n}: fewer than 5, so the test has little power', { n: chg.value }) : String(chg.value)]);
    if (find('carry_over')) out.push([tr('Carry-over'), tr('assumed gone before the next period, as planned; not tested')]);
    if (TWO.includes(T)) out.push([tr('Orders'), tr('{n1} {many} had {b} first, {n2} had {a} first', { n1: nB, n2: nA, many: s.many, a: X.A, b: X.B })]);
    return out;
  }

  /* ---------------- the figure ---------------- */
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const INK = '#1d2b3a', PAL = ['#0072B2', '#D55E00'];
  /* the Mainland-Gart figure: for each order, how many said yes the first time only and the second time only (the engine's table) */
  function mgSvg(table, A, B, tr, sized) {
    if (!Array.isArray(table) || table.length !== 2) return null;
    const rows = [[tr('{b} first', { b: B }), table[1]], [tr('{a} first', { a: A }), table[0]]], top = Math.max(1, ...table.flat()), W = 360, H = 272, L = 46, T = 52, PH = 160, gw = (W - L - 20) / 2;
    const Y = v => T + PH - PH * v / top, TX = (x, y, t, o) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="13" fill="${INK}"${o || ''}>${esc(t)}</text>`;
    let s = `<line x1="${L}" y1="${T}" x2="${L}" y2="${T + PH}" stroke="${INK}" stroke-width="1.2"/><line x1="${L}" y1="${T + PH}" x2="${W - 10}" y2="${T + PH}" stroke="${INK}" stroke-width="1.2"/>`;
    const step = top <= 5 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : Math.ceil(top / 5);
    for (let v = 0; v <= top; v += step) s += `<line x1="${L - 4}" y1="${Y(v).toFixed(1)}" x2="${L}" y2="${Y(v).toFixed(1)}" stroke="${INK}"/>` + TX(L - 7, Y(v) + 4, String(v), ' text-anchor="end"');
    rows.forEach(([name, cnt], i) => {
      const x0 = L + i * gw + gw * 0.2, bw = gw * 0.28;
      cnt.forEach((v, j) => { s += `<rect x="${(x0 + j * bw).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw - 3).toFixed(1)}" height="${(T + PH - Y(v)).toFixed(1)}" fill="${PAL[j]}"/>` + TX(x0 + j * bw + bw / 2 - 1.5, Y(v) - 4, String(v), ' text-anchor="middle"'); });
      s += TX(L + i * gw + gw / 2, T + PH + 18, name, ' text-anchor="middle"');
    });
    /* the key, one entry per row: side by side the two entries ran past the right edge of the figure (text-fixes test 4) */
    [tr('Yes the first time only'), tr('Yes the second time only')].forEach((t, j) => { s += `<rect x="${L + 6}" y="${6 + j * 18}" width="11" height="11" fill="${PAL[j]}"/>` + TX(L + 22, 16 + j * 18, t); });
    s += `<text transform="translate(14 ${(T + PH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="13" fill="${INK}">${esc(tr('Number'))}</text>`;
    const wMm = Math.round(W * 25.4 / 96 * 10) / 10, hMm = Math.round(H * 25.4 / 96 * 10) / 10;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg"${sized ? ` width="${wMm}mm" height="${hMm}mm"` : ''} viewBox="0 0 ${W} ${H}" font-family="Lexend,sans-serif" role="img">${s}</svg>`, w: wMm, h: hMm };
  }
  const mgLegend = (tr, v) => tr('The {many} whose answer changed, by the order they had {b} and {a} (n = {n} {many}). Bars: how many said yes the first time only and the second time only.', v);
  function drawn(kit, X, p) {
    const { el, tr } = kit, F = kit.root.TallyFigures, { D, T, s } = X;
    if (T === 'mainlandgart') {
      const g = mgSvg(X.pr.table, X.A, X.B, tr, false);
      if (!g) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
      return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: g.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), mgLegend(tr, { many: s.many, a: X.A, b: X.B, n: D.groups[0].values.length })));
    }
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const yTitle = `${D.measure}${D.unitShort ? ` (${D.unitShort})` : ''}`, rank = T === 'xoverrank';
    const r = F.make({ ...R.joinedLook(rank, D.groups.map(g => g.name), T === 'logxover'), titles: { x: D.groupCol || null } }, { groups: D.groups.map(g => ({ name: g.name, values: g.values })), yTitle });
    if (!r.ok) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }));
    const legend = tr('{y} of each {one} under each condition, each had in turn (n = {n} {many}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { y: yTitle, one: s.one, many: s.many, n: D.groups[0].values.length,
      mid: rank ? tr('median') : T === 'logxover' ? tr('geometric mean') : tr('mean'), bar: rank ? tr('quartiles') : tr('95% CI') });
    const edit = el('button', { type: 'button', class: 'lnk', text: tr('Edit figure'), onclick: () => { const sh = kit.root.TallyShell; if (sh && sh.go) sh.go('figures'); } });
    return el('div', {}, el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legend)), edit);
  }

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr, f } = kit, X = read(p, kit), { D, pr, T, dd, u } = X;
    const mg = T === 'mainlandgart', rank = T === 'xoverrank';
    const heads = (mg ? ['n', tr('Yes (%)')] : rank ? [R.medHead(u, tr)] : X.log ? [tr('Geometric mean ({u})', { u })] : [tr('Mean ({u})', { u }), tr('SD ({u})', { u })]).map(noEmpty);
    const cell = (g, i) => (mg ? (() => { const yes = D.groups[i].values.filter(v => v === 1).length, n = D.groups[i].values.length; return [String(n), `${yes} (${n ? Math.round(100 * yes / n) : 0})`]; })()
      : rank ? [R.medCell(g.median, D.groups[i].values, v => f(v, dd), tr)] : X.log ? [f(g.geometricMean, dd)] : [f(g.mean, dd), f(g.sd, dd)]);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [D.groupCol || tr('Condition'), ...heads].map(x => el('th', { text: x })))),
      el('tbody', {}, D.order.map((g, i) => el('tr', {}, el('td', { text: g }), ...cell(pr.groups[i] || {}, i).map(v => el('td', { text: v }))))));
    const ck = checkLines(X, tr);
    return { words: sentence(X, tr), table: el('div', {}, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c[0] + ': ' }), c[1] + '.'))) : null), figure: drawn(kit, X, p) };
  }
  function details(p, kit) {
    const { el, tr, f, kv } = kit, X = read(p, kit), { Rs, pr, T, dd, A, B } = X, t = pr.test, e = pr.effect, names = X.D.order;
    const ciT = (c, d) => `${f(c[0], d)} ${tr('to')} ${f(c[1], d)}`, est = [];
    if (T === 'crossover3') {
      for (const q of e.pairs || []) est.push([`${names[q.of[0]]} − ${names[q.of[1]]}`, `${f(q.estimate, dd)}, 95% CI ${ciT(q.ci, dd)}; t(${q.df}) = ${f(q.t, 2)}; ${tr('P (Holm) = {p}', { p: R.P.text(q.pHolm, q.pHolmShown, false) })}`]);
      if (pr.withinUnit) est.push([tr('Within-individual SD'), f(pr.withinUnit.sd, 3)]);
      const unc = (pr.checks || []).find(c => c.id === 'uncorrected_f');
      if (unc) est.push([tr('F test without the correction'), `F(${unc.df[0]}, ${unc.df[1]}) = ${f(unc.value, 2)}, P = ${R.P.text(unc.p, null, false)}`]);
    } else if (T === 'mainlandgart') {
      const tb = pr.table || [];
      if (tb.length === 2) est.push([tr('{b} first: yes the first time only, the second time only', { b: B }), `${tb[1][0]}, ${tb[1][1]}`], [tr('{a} first: yes the first time only, the second time only', { a: A }), `${tb[0][0]}, ${tb[0][1]}`]);
      if (fin(e.estimate)) est.push([tr('Odds ratio {a} against {b}', { a: A, b: B }), `${ratioTxt(f, e.estimate)}${Array.isArray(e.ci) ? `, 95% CI ${ratioTxt(f, e.ci[0])} ${tr('to')} ${e.ci[1] > 1e6 ? '∞' : ratioTxt(f, e.ci[1])}` : ''}`],
        [tr('Odds ratio of the table (the square of the one above)'), ratioTxt(f, e.table && e.table.estimate)]);
    } else {
      const lab = X.log ? tr('{a} / {b} (ratio)', { a: A, b: B }) : noEmpty(tr('{a} − {b} ({du})', { a: A, b: B, du: X.du }));
      est.push([lab, IV.short(e) ? `${f(e.estimate, dd)}, ${IV.words(e, v => f(v, dd), tr('{n} ones', { n: pr.counts.total }), tr)}` : `${f(e.estimate, X.log ? 2 : dd)}, 95% CI ${ciT(e.ci, X.log ? 2 : dd)}`]);
      /* the rank test's interval: half the Hodges-Lehmann interval of the shift between the orders, exact or by the normal approximation, at the level it reaches (review, 5 Dec 2026) */
      if (T === 'xoverrank' && Array.isArray(e.ci)) est.push([tr('Interval method'), (/exact$/.test(String(e.method || '')) ? tr('Hodges-Lehmann, exact') : tr('Hodges-Lehmann, normal approximation'))
        + (fin(e.achievedLevel) ? ' ' + tr('(achieved level {x}%)', { x: (100 * e.achievedLevel).toFixed(1) }) : '') + '; ' + tr('half the interval of the shift between the two orders')]);
      if (pr.bioequivalence) est.push([tr('90% CI of the ratio'), ciT(pr.bioequivalence.ci, 2)]);
      if (pr.period && fin(pr.period.estimate)) est.push([X.log ? tr('Period effect (second period less first, log scale)') : noEmpty(tr('Period effect (second period less first, {du})', { du: X.du })), f(pr.period.estimate, X.log ? 3 : dd)]);
      if (pr.withinUnit) est.push([X.log ? tr('Within-individual coefficient of variation') : noEmpty(tr('Within-individual SD ({du})', { du: X.du })), X.log ? f(100 * pr.withinUnit.cv, 1) + '%' : f(pr.withinUnit.sd, dd)]);
    }
    const stat = T === 'crossover3' ? `F(${f(t.df[0], 2)}, ${f(t.df[1], 2)}) = ${f(t.value, 2)}` : T === 'xoverrank' ? `U = ${t.value}` : T === 'mainlandgart' ? tr("Fisher's exact test") : `t(${t.df}) = ${f(t.value, 2)}`;
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), planWords(T, {}, tr)], model(X, tr) ? [tr('Model'), model(X, tr)] : null, [tr('Statistic'), stat], [tr('P value'), R.P.text(t.p, t.shown, t.belowFloor)], [tr('Carry-over'), tr('assumed gone before the next period; not tested')],
        Rs.planned ? [tr('Significance level'), String(Rs.planned.alpha)] : null]),
      el('h3', { text: tr('Estimate') }), kv(est)];
    return { data: [], test };
  }

  /* ---------------- the report's words (report-writer.js) ---------------- */
  const first = (c, m) => c.results[m.key].primary.result;
  const TESTNAME = { xover: 'Crossover analysis with the period as a term', logxover: 'Crossover analysis on log values with the period as a term', xoverrank: 'Crossover analysis on ranks with the period as a term',
    mainlandgart: 'Mainland-Gart test', crossover3: 'Linear model with the individual, the period and the condition' };
  const report = {
    about(tid, prim, groups, { tr }) {
      return { rank: tid === 'xoverrank', control: '', ownShape: true, units: prim && prim.ok && prim.counts && Number.isInteger(prim.counts.total) ? prim.counts.total : undefined,
        testThe: tid === 'mainlandgart' ? tr('the Mainland-Gart test') : tid === 'crossover3' ? tr('the crossover model') : tr('the crossover analysis'), testName: tr(TESTNAME[tid] || TESTNAME.xover) };
    },
    pairs(entry, names, { norm }) {
      const res = entry && entry.result;
      if (!res || !res.ok || !res.effect) return null;
      if (entry.test === 'crossover3') return (res.effect.pairs || []).map(q => norm(q.of, q.estimate, q.ci, q.pHolm, names));
      if (entry.test === 'logxover' || entry.test === 'mainlandgart') return fin(res.effect.estimate) ? [norm(res.effect.of, NaN, null, res.test.p, names, res.effect.estimate - 1)] : [];
      return [norm(res.effect.of, res.effect.estimate, IV.ci95(res.effect), res.test.p, names, res.effect.estimate)];
    },
    rankWay: (test, res) => (test === 'xoverrank' && res && res.effect ? res.effect.estimate : undefined),
    overall(c, { tr, rich, merge, bound, P, fixed, fmtT, R: Rf, inText }) {
      const out = [];
      c.measures.forEach((m, i) => {
        const t = Rf(c, m).primary.result.test, name = c.measures.length > 1 ? inText(m) + ' ' : '';
        if (i) out.push('; ');
        out.push(...(c.test === 'crossover3' ? rich('{name}F({d1}, {d2}) = {F}, {P} = {p}', { name, d1: fixed(t.df[0], 2), d2: fixed(t.df[1], 2), F: fixed(t.value, 2), P, p: fmtT(t) })
          : c.test === 'xoverrank' ? rich('{name}U = {U}, {P} = {p}', { name, U: fixed(t.value, Number.isInteger(t.value) ? 0 : 1), P, p: fmtT(t) })
            : c.test === 'mainlandgart' ? rich('{name}{P} = {p}', { name, P, p: fmtT(t) })
              : rich('{name}t({d}) = {t}, {P} = {p}', { name, d: t.df, t: fixed(t.value, 2), P, p: fmtT(t) })));
      });
      return bound(merge([tr(TESTNAME[c.test] || TESTNAME.xover) + ': ', ...out, '.']));
    },
    testRow(c, nP, { tr }) {
      const v = { one: c.one, many: c.many };
      return ({ xover: tr("Crossover analysis with the period as a term, two-sided: the difference between each {one}'s first and second readings, compared between the two orders by a two-sample t test; half the difference is the effect of the condition (Hills and Armitage 1979)", v),
        logxover: tr("Crossover analysis on log values with the period as a term, two-sided: the difference between each {one}'s first and second log readings, compared between the two orders by a two-sample t test; half the difference, turned back, is the ratio of the conditions (Hills and Armitage 1979)", v),
        xoverrank: tr("Crossover analysis on ranks with the period as a term, two-sided: the difference between each {one}'s first and second readings, compared between the two orders by the Mann-Whitney test; half the Hodges-Lehmann shift is the effect of the condition (Koch 1972)", v),
        mainlandgart: tr("Mainland-Gart test, two-sided: Fisher's exact test on the {many} whose answer changed, by order; the square root of the table's odds ratio is the odds ratio of the conditions (Gart 1969)", v),
        crossover3: tr("Linear model with the individual, the period and the condition; F test for the condition with the Greenhouse-Geisser correction, then each of the {n} pairs of conditions with Holm's adjustment, two-sided (Jones and Kenward 2014)", { n: nP }) })[c.test] || '';
    },
    shapeRow(c, { tr, R: Rf }) {
      const r = Rf(c, c.measures[0]).primary.result, ck = r.checks || [], sw = ck.find(x => x.id === 'period_difference_shape' || x.id === 'residual_shape');
      if (c.test === 'xoverrank') return tr('The Mann-Whitney test ranks the period differences, so it does not assume a normal shape');
      if (c.test === 'mainlandgart') return tr("Fisher's exact test counts the answers that changed, so it assumes no shape");
      if (!sw) return tr('Normality: not known');
      const what = c.test === 'crossover3' ? tr('the residuals') : tr('the period differences');
      if (sw.outcome === 'not_run') return tr('Shapiro-Wilk on {what}: not run; too few to judge the shape', { what });
      return tr('Shapiro-Wilk on {what}: W = {w}, P = {p}, {m}', { what, w: sw.value.toFixed(2), p: sw.p < 0.001 ? '< 0.001' : sw.p.toFixed(2), m: sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('not consistent with a normal distribution') });
    },
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: T => ({ rank: T.id === 'xoverrank', median: T.id === 'xoverrank', welchPairs: false, unitLines: true }),
    methodsFirst(c, { rich, I }) {
      const pl = c.plan, k = c.groups.length, v = { n: c.ns[0], who: c.who, latin: pl.latin ? I(pl.latin) : '', ids: c.data.ids || '', k, list: k === 2 ? c.groups.join(' and ') : c.groups.join(', ') };
      if (k === 2) return rich(pl.latin && v.ids ? '{n} {who} ({latin}), {ids}, each had both conditions ({list}) in turn, in an order drawn by lot.' : pl.latin ? '{n} {who} ({latin}), each had both conditions ({list}) in turn, in an order drawn by lot.'
        : v.ids ? '{n} {who}, {ids}, each had both conditions ({list}) in turn, in an order drawn by lot.' : '{n} {who}, each had both conditions ({list}) in turn, in an order drawn by lot.', v);
      return rich(pl.latin && v.ids ? '{n} {who} ({latin}), {ids}, each had all {k} conditions ({list}) in turn, in an order drawn by lot.' : pl.latin ? '{n} {who} ({latin}), each had all {k} conditions ({list}) in turn, in an order drawn by lot.'
        : v.ids ? '{n} {who}, {ids}, each had all {k} conditions ({list}) in turn, in an order drawn by lot.' : '{n} {who}, each had all {k} conditions ({list}) in turn, in an order drawn by lot.', v);
    },
    resultsText(c, { tr, rich, merge, bound, P, fixed, fmtT }) {
      const out = [], A = c.groups[1], B = c.groups[0];
      c.measures.forEach((m, i) => {
        const r = first(c, m), t = r.test, e = r.effect, d = Number.isInteger(m.decimals) ? Math.min(3, Math.max(1, m.decimals)) : 3, u = m.unit && m.unit !== '%' ? ' ' + m.unit : m.unit || '', name = m.name;
        if (i) out.push(' ');
        if (c.test === 'crossover3') {
          const sig = t.p < c.alpha, lead = sig ? tr('{name} differed between the conditions', { name }) : tr('{name} did not differ significantly between the conditions', { name });
          out.push(...bound(rich('{lead} (F({d1}, {d2}) = {F}, {P} = {p}, Greenhouse-Geisser corrected).', { lead, d1: fixed(t.df[0], 2), d2: fixed(t.df[1], 2), F: fixed(t.value, 2), P, p: fmtT(t) })));
          for (const q of e.pairs || []) { const sg = q.pHolm < c.alpha, v = { name, a: c.groups[q.of[0]], b: c.groups[q.of[1]], x: fixed(q.estimate, d), u, lo: fixed(q.ci[0], d), hi: fixed(q.ci[1], d), P, p: R.P.text(q.pHolm, q.pHolmShown, false) };
            const head = sg && q.estimate > 0 ? tr('{name} was higher under {a} than under {b}', v) : sg && q.estimate < 0 ? tr('{name} was lower under {a} than under {b}', v) : sg ? tr('{name} differed between {b} and {a}', v) : tr('{name} did not differ significantly between {b} and {a}', v);
            out.push(' ', ...bound(rich('{head} (mean difference, {a} minus {b}: {x}{u}, 95% CI {lo} to {hi}, Holm-adjusted {P} = {p}).', Object.assign(v, { head })))); }
          return;
        }
        const w = way(c.test, e), sig = t.p < c.alpha;
        if (c.test === 'mainlandgart' && !fin(e.estimate)) { out.push(...bound(rich(e.reason ? '{name}: too few answers changed to compare {a} with {b}; {P} = {p}.' : '{name}: no finite odds ratio, because in one order every changed answer went in one direction; {P} = {p}.', { name, a: A, b: B, P, p: fmtT(t) }))); return; }
        const lead = c.test === 'mainlandgart' ? (sig && w > 0 ? tr('A yes for {name} was more likely under {a} than under {b}', { name, a: A, b: B }) : sig && w < 0 ? tr('A yes for {name} was less likely under {a} than under {b}', { name, a: A, b: B }) : tr('{name} did not differ significantly between {b} and {a}', { name, a: A, b: B }))
          : sig && w > 0 ? tr('{name} was higher under {a} than under {b}', { name, a: A, b: B }) : sig && w < 0 ? tr('{name} was lower under {a} than under {b}', { name, a: A, b: B }) : sig ? tr('{name} differed between {b} and {a}', { name, a: A, b: B }) : tr('{name} did not differ significantly between {b} and {a}', { name, a: A, b: B });
        const e95 = c.test === 'mainlandgart' ? e.ci : IV.ci95(e), two = c.test === 'logxover' || c.test === 'mainlandgart';
        const ci = Array.isArray(e95) ? tr(', 95% CI {lo} to {hi}', { lo: fixed(e95[0], two ? 2 : d), hi: e95[1] > 1e6 ? '∞' : fixed(e95[1], two ? 2 : d) }) : '';
        const est = c.test === 'xoverrank' ? tr('Hodges-Lehmann shift, {a} minus {b}: {x}{u}{ci}', { a: A, b: B, x: fixed(e.estimate, d), u, ci })
          : c.test === 'logxover' ? tr('ratio {a} over {b}: {x}{ci}', { a: A, b: B, x: fixed(e.estimate, 2), ci }) : c.test === 'mainlandgart' ? tr('odds ratio, {a} against {b}: {x}{ci}', { a: A, b: B, x: fixed(e.estimate, 2), ci })
            : tr('mean difference, {a} minus {b}: {x}{u}{ci}', { a: A, b: B, x: fixed(e.estimate, d), u, ci });
        const stat = c.test === 'xoverrank' ? 'U = ' + fixed(t.value, Number.isInteger(t.value) ? 0 : 1) + ', ' : c.test === 'mainlandgart' ? '' : tr('t({df}) = {t}, ', { df: t.df, t: fixed(t.value, 2) });
        out.push(...bound(rich('{lead} ({est}; {stat}{P} = {p}).', { lead, est, stat, P, p: fmtT(t) })));
      });
      return merge(out);
    },
    figureCaption(c, { tr, list, withUnit }) {
      const which = c.measures.length > 1 ? list(c.measures.map(withUnit)) : c.measures[0] ? c.measures[0].name : '';
      if (c.test === 'mainlandgart') return mgLegend(tr, { many: c.many, a: c.groups[1], b: c.groups[0], n: c.ns[0] });
      return tr('{which} of {who} under each condition, each had in turn (n = {n} {many}). Each dot is one {one}; tied values sit side by side. Grey lines join the readings of each {one}. Bold mark: {mid}.', { which, who: c.who, n: c.ns[0], many: c.many, one: c.one, mid: c.test === 'xoverrank' ? tr('median') : c.test === 'logxover' ? tr('geometric mean') : tr('mean'), bar: c.test === 'xoverrank' ? tr('quartiles') : tr('95% CI') });
    },
    checkRows(c, { tr, row, R: Rf }) {
      const r = Rf(c, c.measures[0]).primary.result, X = { pr: r, T: c.test, s: { many: c.many }, alpha: c.alpha, log: c.test === 'logxover', A: c.groups[1], B: c.groups[0] };
      const rows = [row(tr('Pairing'), tr('Each {one} had every condition in turn, and the analysis compares each {one} with itself, with the period as a term', { one: c.one }))];
      for (const [k, v] of checkLines(X, tr)) rows.push(row(k, cap(v)));
      rows.push(row(tr('Several comparisons'), c.test === 'crossover3' ? tr("{n} pairs of conditions are compared; Holm's adjustment was applied to the P of each pair; an overall P is not adjusted", { n: (r.effect.pairs || []).length }) : tr('Only one comparison is made, so no adjustment was needed')));
      return rows;
    },
    effectExtra(c, { tr, fixed, row, R: Rf }) {
      const r = Rf(c, c.measures[0]).primary.result, e = r.effect, A = c.groups[1], B = c.groups[0];
      if (c.test === 'crossover3') return [row(tr('Mean differences (95% CI)'), (e.pairs || []).map(q => `${c.groups[q.of[0]]} − ${c.groups[q.of[1]]}: ${fixed(q.estimate, 2)} (${fixed(q.ci[0], 2)} ${tr('to')} ${fixed(q.ci[1], 2)})`).join('; ') + '. ' + tr('Each pair alone; the intervals are not adjusted for the several pairs.'))];
      if (c.test === 'mainlandgart') return [row(tr('Odds ratio'), fin(e.estimate) ? tr('{a} against {b}: {x} (95% CI {lo} to {hi}). The square root of the conditional odds ratio of the changed answers', { a: A, b: B, x: fixed(e.estimate, 2), lo: fixed(e.ci[0], 2), hi: e.ci[1] > 1e6 ? '∞' : fixed(e.ci[1], 2) }) : tr('not given: too few answers changed'))];
      if (c.test === 'xoverrank') return [row(tr('Median shift'), tr('{a} − {b}: {x} ({ci}). Half the Hodges-Lehmann shift between the period differences of the two orders', { a: A, b: B, x: fixed(e.estimate, 2), ci: IV.short(e) ? IV.words(e, v => fixed(v, 2), tr('n = {n}', { n: c.ns[0] }), tr) : Array.isArray(e.ci) ? tr('95% CI {lo} to {hi}', { lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2) }) : tr('no interval') }))];
      if (c.test === 'logxover') return [row(tr('Ratio'), tr('{a} over {b}: {x} (95% CI {lo} to {hi}; 90% CI {l9} to {h9}). Within-{one} coefficient of variation {cv}%', { a: A, b: B, x: fixed(e.estimate, 2), lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2), l9: fixed(r.bioequivalence.ci[0], 2), h9: fixed(r.bioequivalence.ci[1], 2), one: c.one, cv: fixed(100 * r.withinUnit.cv, 1) }))];
      return [row(tr('Mean difference'), tr('{a} − {b}: {x} (95% CI {lo} to {hi}). Within-{one} SD {sd}', { a: A, b: B, x: fixed(e.estimate, 2), lo: fixed(e.ci[0], 2), hi: fixed(e.ci[1], 2), one: c.one, sd: fixed(r.withinUnit.sd, 2) }))];
    },
  };

  /* two registrations: the Mainland-Gart test (yes or no) has its own pages before the run and draws its own Figure 1 for the report;
     the others keep the groups' pages and the report's dots figure (report-page.js figure1 takes a family's draw for all its tests) */
  const pick = ids => Object.fromEntries(Object.entries(TESTS).filter(([id]) => ids.includes(id)));
  const pickN = ids => Object.fromEntries(Object.entries(NAMES).filter(([id]) => ids.includes(id)));
  const NUM = ['xover', 'logxover', 'xoverrank', 'crossover3'];
  /* the chooser's name for crossover3 with shared holders in turn (choice.js: one value per holder under each condition, then the model
     with the holder): run as chosen (job last-routes, 6 Dec 2026; the walk of the whole answer space, tests/no-dead-ends.test.mjs) */
  const C3_HELD = /^One value per (\S+) under each condition, then Linear model with the \1, the period and the condition \(F test for the condition\)$/;
  const named = id => (id === 'crossover3' ? Object.assign([], { includes: n => C3_HELD.test(String(n)) }) : []);
  R.register({ id: 'crossover', tests: pick(NUM), names: pickN(NUM), fits, runs, view, details, input, plans, named, planWords, planCompares, perUnit, plannedAs, report });
  R.register({ id: 'crossoveryn', tests: pick(['mainlandgart']), names: pickN(['mainlandgart']), fits, runs, view, details, input, plans, planWords, planCompares, perUnit, plannedAs, screen,
    report: Object.assign({}, report, {
      /* Results: the yes answers under each condition and the changed answers by order, in place of means of 0 and 1 */
      section(id, c, kit) {
        if (id !== 'results') return null;
        const { tr } = kit, m = c.measures[0], r = m && first(c, m); if (!r || !r.ok) return null;
        const gs = c.results[m.key].input.groups, tb = r.table || [[0, 0], [0, 0]], A = c.groups[1], B = c.groups[0];
        const [nA, nB] = r.counts && r.counts.byOrder ? r.counts.byOrder : [0, 0];
        const t1 = { columns: [tr('Condition'), 'n', tr('Yes (%)')], rows: gs.map(g => { const y = g.values.filter(v => v === 1).length; return [g.name, String(g.values.length), `${y} (${Math.round(100 * y / (g.values.length || 1))})`]; }) };
        const t2 = { columns: [tr('Order'), 'n', tr('Yes the first time only'), tr('Yes the second time only'), tr('Unchanged')],
          rows: [[tr('{b} first', { b: B }), String(nB), String(tb[1][0]), String(tb[1][1]), String(nB - tb[1][0] - tb[1][1])], [tr('{a} first', { a: A }), String(nA), String(tb[0][0]), String(tb[0][1]), String(nA - tb[0][0] - tb[0][1])]] };
        const e = r.effect, t = r.test, w = way('mainlandgart', e), sig = t.p < c.alpha, name = m.name;
        const lead = !fin(e.estimate) ? (e.reason ? tr('{name}: too few answers changed to compare {a} with {b}', { name, a: A, b: B }) : tr('{name}: no finite odds ratio, because in one order every changed answer went in one direction', { name }))
          : sig && w > 0 ? tr('A yes for {name} was more likely under {a} than under {b}', { name, a: A, b: B }) : sig && w < 0 ? tr('A yes for {name} was less likely under {a} than under {b}', { name, a: A, b: B }) : tr('{name} did not differ significantly between {b} and {a}', { name, a: A, b: B });
        const est = fin(e.estimate) ? tr("odds ratio, {a} against {b}: {x}, 95% CI {lo} to {hi}; Mainland-Gart test, Fisher's exact test on the {k} whose answer changed, P = {p}", { a: A, b: B, x: kit.fixed(e.estimate, 2), lo: kit.fixed(e.ci[0], 2), hi: e.ci[1] > 1e6 ? '∞' : kit.fixed(e.ci[1], 2), k: tb.flat().reduce((x, y) => x + y, 0), p: R.P.text(t.p, t.shown, t.belowFloor) })
          : tr("Mainland-Gart test, P = {p}", { p: R.P.text(t.p, t.shown, t.belowFloor) });
        return { id: 'results', heading: tr('Results'), tables: [t1, t2], paragraphs: [lead + ' (' + est + ').', tr('How the test was chosen, the checks and the methods are in the supplementary information.')] };
      },
      draw(c, pageW, { tr }) {
        /* c: the report page's inputs (report-page.js figure1), as families/factormodels.js reads them */
        const m = (c.measures || (c.plan && c.plan.measures) || [])[0], run = m && c.results && c.results[m.key], r = run && run.primary && run.primary.result;
        const names = run && run.input && Array.isArray(run.input.groups) ? run.input.groups.map(x => x.name) : [];
        const g = r && r.ok && names.length === 2 ? mgSvg(r.table, names[1], names[0], tr, true) : null;
        return g ? { ok: true, svg: g.svg, page: { w: g.w, h: g.h } } : { ok: false, reason: R.figureWords('no-data', tr) };
      },
    }) });
})(typeof window !== 'undefined' ? window : globalThis);

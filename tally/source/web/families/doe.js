// Designed experiments (job stats-g3-s2, 10 Dec 2026; rows 3.11, 3.12, 3.13 and 3.23 of docs/STATS-PROGRESS.md): one run is one unit, the factors
// are columns of the sheet picked on the "You chose" page (screen more), kept on the plan's choice by name (designFactors; designOrder for a surface).
//   factorial_effects     every effect and interaction of a two-level factorial; t tests on the error of replicate runs when there are any, else
//                         Lenth's margins (Lenth 1989); the half-normal plot (Daniel 1959). Engine door factorial_effects (lm/doe.mjs)
//   lenth                 Lenth's method on the effects of an unreplicated two-level design: the pseudo standard error, the margin of error (ME) and
//                         the simultaneous margin (SME), the half-normal plot with both margins. Doors factorial_effects, then lenth on its effects
//   fractional_factorial  the main effects of a two-level fraction, its resolution and aliases (counted on the runs). Door fractional_factorial;
//                         with no runs left for the error, Lenth's margins on the main effects (door lenth)
//   plackett_burman       the main effects of a screening design, its partial aliasing. Door plackett_burman; Lenth as above
//   response_surface      the second-order (or first-order) model in the factors as entered, its canonical analysis and lack of fit; a contour
//                         plot of the fitted surface over the first two factors. Door response_surface
// The hand-over (handover.js doeFamily) codes the two-level factors -1 and +1. Numbers come only from the engine; the page only draws the engine's
// fitted equation. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { factorial_effects: 'Two-level factorial effects', lenth: "Lenth's test of effects", fractional_factorial: 'Fractional factorial effects',
    plackett_burman: 'Plackett-Burman screening', response_surface: 'Response surface' };
  const NB = ' ', MOST = { response_surface: 9, fractional_factorial: 16, plackett_burman: 23 }, MOST_TWO = 8;   /* as handover.js DOE_MOST */
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* four significant figures (brief of job stats-g3-s2), a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const twoLevel = id => id !== 'response_surface';
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  /* the engine's refusals of a design, under codes of their own (engine-adapter.js words them) */
  const REASONS = { input_refused: 'doe_layout', bad_input: 'doe_layout' };

  /* ---------------- the engine ---------------- */
  const call1 = async (call, A, id, input, options) => { const r = Object.assign(await call(A, id, input, options || {}), { test: id }); const q = r.result;
    if (q && q.ok === false && REASONS[q.reason]) r.result = Object.assign({}, q, { reason: REASONS[q.reason], engineReason: q.reason });
    return r; };
  const finiteEffects = r => (r && Array.isArray(r.effects) ? r.effects.filter(e => fin(e.effect)).map(e => ({ term: e.term, effect: e.effect })) : []);
  async function runs(A, id, input, options, unit, call) {
    const data = { design: input.design, y: input.y }, robustness = [];
    let primary;
    if (id === 'lenth') {
      const fe = await call1(call, A, 'factorial_effects', data, {});
      if (!fe.result || fe.result.ok !== true) primary = Object.assign({}, fe, { test: 'lenth' });
      else {
        const e = finiteEffects(fe.result);
        primary = e.length >= 3 ? await call1(call, A, 'lenth', { effects: e }, {}) : { test: 'lenth', result: { ok: false, analysis: 'lenth', reason: 'doe_too_few_effects' } };
        robustness.push(fe);
      }
    } else if (id === 'response_surface') {
      primary = await call1(call, A, id, data, { order: options && options.order === 1 ? 1 : 2 });
      const q = primary.result;
      /* a second-order term the runs cannot estimate (fewer than 3 settings, too few runs): no canonical analysis, so no result */
      if (q && q.ok === true && q.reason === 'aliased-terms') primary.result = { ok: false, analysis: id, reason: 'doe_surface_aliased' };
    } else {
      primary = await call1(call, A, id, data, {});
      const q = primary.result;
      /* the half-normal scores of the main effects, for the figure; Lenth's margins on them are used only when no runs are left for the error */
      if (q && q.ok === true && id !== 'factorial_effects') { const e = finiteEffects(q); if (e.length >= 3) robustness.push(await call1(call, A, 'lenth', { effects: e }, {})); }
    }
    return { primary, robustness, power: null, means: [] };
  }
  const fits = (id, input) => (rec(input) && Array.isArray(input.design) && Array.isArray(input.y) && input.design.length === input.y.length ? null : 'test_not_in_adapter');
  /* what the adapter's result keeps: the runs as one set of values (the Result page counts them) */
  function input(b) { const q = b.input; return { groups: [{ name: q.measure, values: q.y }], missing: [{ name: q.measure, count: 0 }] }; }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/blocks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'response_surface'
    ? { level: tr('Significance level {a}, one model of the surface', { a: alpha }), comparisons: tr('The model') }
    : { level: tr('Significance level {a}, each effect judged', { a: alpha }), comparisons: tr('The effects') });
  /* a refusal for what the "You chose" page asks: the page shows its form, with the problem beside the field (job stats-g3-s2) */
  const ASKS = ['doe_factors_missing', 'doe_factors_repeat', 'doe_not_two_levels', 'doe_levels_not_numbers', 'doe_surface_levels', 'doe_too_many_factors'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet: the measurement, and every other column a factor may be ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  function gather({ t, X, a, labels, picks }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, idc = w.id, c = Object.assign({}, picks || {}, choiceOf(a)), cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => j !== y && j !== idc && nm(j));
    const picked = Array.isArray(c.designFactors) ? c.designFactors.map(n => cand.find(j => nm(j) === String(n).trim())).filter(j => j !== undefined) : [];
    const rows = [];
    for (let r = 0; r < t.rows; r++) {
      if ([y, ...picked].concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === y || (idc >= 0 && q.col === idc)));
      const mk0 = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const full = !!cell(y, r) && picked.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? cell(y, r) : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    /* each column a factor may be: its settings among the rows with a value (the form checks them beside the field) */
    const live = rows.filter(q => !q.mark && cell(y, q.row));
    const factors = cand.map(j => { const v = [...new Set(live.map(q => cell(j, q.row)).filter(Boolean))]; return { name: nm(j), levels: v, numeric: v.length > 0 && v.every(x => NUMERIC.test(x)) }; }).filter(f => f.levels.length);   /* an empty column is no factor */
    const head = X.header(t, y);
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: '', factors, chosen: picked.map(nm), designOrder: c.designOrder === 1 ? 1 : 2, runIds: idc >= 0 };
  }

  /* ---------------- the "You chose" page: the factors, picked from the sheet's columns ---------------- */
  /* the problems of the factors picked, each tied to its field: [[column name or '', words]]; none before anything is picked */
  function problems(d, id, tr) {
    const out = [], two = twoLevel(id), need = d.designOrder === 1 ? 2 : 3, runs = d.rows.filter(r => !r.mark && r.value !== '').length;
    /* a fraction or a Plackett-Burman design: up to runs - 1 factors (fix round 1) */
    const most = id === 'fractional_factorial' || id === 'plackett_burman' ? Math.max(1, Math.min(MOST[id], runs - 1)) : MOST[id] || MOST_TWO;
    if (!d.chosen.length) return out;
    /* fewer than 2: the legend asks for them, no cross (fix round 1) */
    if (d.chosen.length > most) out.push(['', tr('Choose at most {n} factors.', { n: most })]);
    for (const n of d.chosen) {
      const f = d.factors.find(q => q.name === n); if (!f) continue;
      const k = f.levels.length;
      if (two && k !== 2) out.push([n, tr('{f} has {k} settings; each factor of a two-level design needs exactly 2.', { f: n, k })]);
      else if (!two && !f.numeric) out.push([n, tr('{f} has settings that are not numbers.', { f: n })]);
      else if (!two && k < need) out.push([n, tr('{f} has {k} settings; this model needs at least {m}.', { f: n, k, m: need })]);
    }
    return out;
  }
  /* each problem is a check row with an id, which the box it is about names in aria-describedby; result.js makes a row that turns bad an alert
     (the check-row ids of job stats-g3-s1). Nothing is crossed before a box is ticked */
  const rowId = (name, i) => (name ? 'doe-chk-' + i : 'doe-chk-count');
  function screen(d, an, { tr, el }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([n, t], i) => [n, t, rowId(n, i)]), ids = live.map(r => r.id);
    const general = bad.find(b => !b[0]), errOf = n => { const b = bad.find(q => q[0] === n) || (general && d.chosen.includes(n) ? general : null); return b ? b[2] : null; };
    const more = save => {
      const boxes = d.factors.map(f => el('label', { class: 'doef' }, el('input', { type: 'checkbox', 'data-field': 'designFactors', 'data-col': f.name, checked: d.chosen.includes(f.name) ? true : null,
        'aria-invalid': errOf(f.name) ? 'true' : null, 'aria-describedby': errOf(f.name),
        onchange: e => { const set = e.currentTarget.closest('fieldset'); save({ designFactors: [...set.querySelectorAll('input[data-field="designFactors"]')].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }),
      ' ', el('span', { text: f.name })));
      const order = id === 'response_surface' ? el('label', { class: 'doeo' }, el('span', { text: tr('Model') }), ' ',
        el('select', { 'aria-label': tr('Model'), 'data-field': 'designOrder', onchange: e => save({ designOrder: e.currentTarget.value === '1' ? 1 : 2 }) },
          el('option', { value: '2', text: tr('Second order, with curvature'), selected: d.designOrder === 1 ? null : true }), el('option', { value: '1', text: tr('First order, a plane'), selected: d.designOrder === 1 ? true : null }))) : null;
      return el('div', { 'data-design': 'doe' }, el('fieldset', {}, el('legend', { text: d.chosen.length < 2 ? tr('Choose at least 2 factors') : tr('Factors') }), boxes), order);
    };
    const k = d.chosen.length;
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Measurement'), tr('Factors'), tr('Runs')], cells: [d.measureCol, String(k), String(live.length)], more,
      /* Run test waits until the factors are picked and fit; nothing is crossed before the user has picked (lesson of job stats-g3-s1) */
      ready: k >= 2,
      checks: (k && !bad.length ? [[true, tr('Factors: {f}', { f: d.chosen.join(', ') })]] : bad.map(b => [false, b[1], b[2]]))
        .concat(d.runIds ? [[new Set(ids).size === ids.length, tr('One row per run')]] : [])
        .concat([[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, Rs.robustness || []);
  }
  function facts(D, pr, T, alpha, unit, extra) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '', coding = Array.isArray(g.coding) ? g.coding : [];
    const of = t => (extra.find(e => e && e.test === t) || {}).result;
    const fe = of('factorial_effects'), ln = of('lenth');
    const eff = T === 'lenth' ? fe : T === 'response_surface' ? null : pr;
    const len = T === 'lenth' ? pr : T === 'factorial_effects' ? (pr && rec(pr.lenth) ? pr.lenth : null) : ln && ln.ok === true ? ln : null;
    const hn = T === 'factorial_effects' ? pr.halfNormal : len && Array.isArray(len.halfNormal) ? len.halfNormal : null;
    const points = Array.isArray(g.points) ? g.points : null;
    return { D, pr, T, alpha, unit: unit || {}, u, ut: u ? (u === '%' ? '%' : NB + u) : '', coding, names: coding.map(c => bare(c.name)), eff, len, hn, points,
      alias: T === 'factorial_effects' || T === 'lenth' ? fractionOf(eff, points) : null,
      n: unit && fin(unit.n) ? unit.n : (D.groups && D.groups[0] ? D.groups[0].values.length : 0), m: R.lowName(bare(D.measure)) };
  }
  /* a fraction analysed with every interaction (fix round 1): the full fit leaves out each term whose column of the runs equals, or is minus, an
     estimated one's; each estimated term gets that chain, and the resolution is the shortest term whose column is the same in every run (the
     defining relation). null for a full factorial, or when the runs are not all coded -1 and +1 */
  function fractionOf(eff, points) {
    if (!eff || !Array.isArray(eff.effects) || !Array.isArray(points) || !points.length || !points.every(r => Array.isArray(r) && r.every(v => v === 1 || v === -1))) return null;
    const col = t => points.map(r => String(t).split('').reduce((p, ch) => p * (r[ch.charCodeAt(0) - 65] || 0), 1));
    const est = eff.effects.filter(e => fin(e.effect)), out = eff.effects.filter(e => !fin(e.effect)), cols = new Map(est.map(e => [e.term, col(e.term)]));
    const chains = new Map(est.map(e => [e.term, []])), covered = new Set();
    let resolution = Infinity;
    for (const a of out) {
      const c = col(a.term);
      if (c.every(v => v === c[0])) { resolution = Math.min(resolution, String(a.term).length); covered.add(a.term); continue; }
      for (const e of est) { const k = cols.get(e.term); const same = c.every((v, i) => v === k[i]), minus = c.every((v, i) => v === -k[i]);
        if (same || minus) { chains.get(e.term).push({ term: a.term, sign: same ? 1 : -1 }); covered.add(a.term); break; } }
    }
    if (!fin(resolution)) return null;
    return { chains, resolution, all: covered.size === out.length };
  }
  /* a term of a two-level design (engine letters, "AB") or of a surface ("x1:x2", "(Intercept)") in the sheet's own names */
  function termName(x, t, tr) {
    if (x.T === 'response_surface') {
      if (t === '(Intercept)') return tr('Intercept');
      const ps = String(t).split(':').map(s => x.names[Number(s.slice(1)) - 1] || s);
      return ps.length === 2 && ps[0] === ps[1] ? ps[0] + '²' : ps.join(' × ');
    }
    return String(t).split('').map(ch => x.names[ch.charCodeAt(0) - 65] || ch).join(' × ');
  }
  /* an estimated effect with its alias chain up to two-factor interactions (a fraction; fix round 1): "Speed = Temperature × Time" */
  function effectName(x, t, tr, inText) {
    const own = termName(x, t, tr), ch = x.alias && x.alias.chains.get(t), rest = ch ? ch.filter(q => String(q.term).length <= 2).map(q => (q.sign < 0 ? '−' : '') + termName(x, q.term, tr)) : [];
    if (!rest.length) return own;
    return inText ? own + ' (= ' + rest.join(' = ') + ')' : [own].concat(rest).join(' = ');   /* in a sentence the chain is in brackets, so a list of effects stays readable */
  }
  const resolutionWords = (res, tr) => { const r = ROMAN[res] || String(res);
    return res <= 3 ? tr('The design is of resolution {r}: each main effect is mixed with two-factor interactions, so an effect may come from either.', { r })
      : res === 4 ? tr('The design is of resolution {r}: the main effects are not mixed with two-factor interactions, which are mixed with each other.', { r })
        : tr('The design is of resolution {r}: the main effects and two-factor interactions are not mixed with each other.', { r }); };
  /* the effects shown: those the engine estimated (an effect the runs cannot tell apart from another is said in the checks) */
  const effectsOf = x => (x.eff && Array.isArray(x.eff.effects) ? x.eff.effects.filter(e => fin(e.effect)) : []);
  const aliasedOf = x => (x.eff && Array.isArray(x.eff.effects) ? x.eff.effects.filter(e => !fin(e.effect)) : []);
  /* the effects have t tests when runs are left for the error (replicates, or a main-effects model with spare runs) */
  /* Lenth's test on repeated runs uses the t tests too, said in a note (fix round 1: Lenth's method is for designs with no repeated runs) */
  const hasP = x => !!x.eff && x.eff.dfResidual > 0;
  const lenthReplaced = x => x.T === 'lenth' && hasP(x);
  const lenthShown = x => !hasP(x) && !!x.len && fin(x.len.me);
  const beyond = (x, e, tr) => (!lenthShown(x) ? '' : Math.abs(e.effect) > x.len.sme ? tr('Beyond SME') : Math.abs(e.effect) > x.len.me ? tr('Beyond ME') : tr('No'));

  /* what the engine reports beside the result: each caution in one plain sentence, for the page and the Report */
  function noteLines(x, tr) {
    const out = [], { pr, T } = x;
    if (twoLevel(T)) {
      const al = aliasedOf(x);
      if (x.alias) out.push(resolutionWords(x.alias.resolution, tr), tr('The runs are a fraction of the full design: each effect shown is mixed with the effects named beside it, and with interactions of three or more factors.'));
      if (al.length && !(x.alias && x.alias.all)) out.push(tr('Some effects could not be estimated, because the runs do not tell them apart from others: {list}.', { list: al.map(e => termName(x, e.term, tr)).join(', ') }));
      for (const c of x.coding) if (c.by === 'order') out.push(tr('{f}: "{lo}" was taken as the low setting and "{hi}" as the high one, so a positive effect means a higher mean at "{hi}".', { f: bare(c.name), lo: c.low, hi: c.high }));
      if (x.len && (x.len.s0 === 0 || (Array.isArray(x.len.warnings) && x.len.warnings.includes('zero-median')))) out.push(tr("More than half the effects are exactly zero, so Lenth's margins are zero and cannot judge the effects."));
      if (lenthReplaced(x)) out.push(tr("Some runs were repeated, so each effect was tested by a t test on the error of the repeated runs, in place of Lenth's method, which is for designs with no repeated runs."));
      if (!hasP(x) && !x.len) out.push(tr("No runs were left over to measure the error, and there are too few effects for Lenth's method, so no effect could be judged."));
    }
    if (T === 'fractional_factorial' && fin(pr.resolution)) out.push(resolutionWords(pr.resolution, tr));
    if ((T === 'fractional_factorial' || T === 'plackett_burman') && pr.partialAliasing === true) out.push(tr('Some main effects are partly mixed with two-factor interactions, so a large interaction can shift them.'));
    if (T === 'response_surface') {
      const l = pr.lackOfFit || {};
      if (l.reason === 'no-replicates') out.push(tr('No setting was run more than once, so the lack of fit could not be tested.'));
      else if (l.reason === 'no-lack-of-fit-df') out.push(tr('There are no more distinct settings than terms in the model, so the lack of fit could not be tested.'));
      else if (l.reason === 'zero-pure-error') out.push(tr('The repeated runs gave identical values, so the lack of fit could not be tested against them.'));
      else if (fin(l.p) && l.p < x.alpha) out.push(tr('The lack of fit was significant ({pp}), so the fitted surface misses part of the pattern of the runs.', { pp: R.P.eq(l.p, '', false) }));
      const c = pr.canonical;
      if (c && c.insideDesign === false && Array.isArray(c.stationary)) out.push(tr('The stationary point lies outside the settings of the runs, so it is an extrapolation.'));
    }
    return out;
  }

  /* ---------------- the words: a plain sentence, then the scientific one ---------------- */
  function wordsOf(x, tr, P) {
    const m = x.m;
    if (x.T === 'response_surface') return surfaceWords(x, tr, P);
    const es = effectsOf(x), nm = e => effectName(x, e.term, tr, true);
    if (hasP(x)) {
      /* the three largest effects shown in the sentence, the others in the table (fix round 1) */
      const bySize = es.slice().sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)), act = bySize.filter(e => fin(e.p) && e.p < x.alpha), top = bySize[0], few = act.slice(0, 3), more = act.length - few.length;
      const lead = !act.length ? tr('None of the effects on the mean of {m} was significant', { m }) : tr('{list} changed the mean of {m} significantly', { list: joinNames(few.map(nm), tr), m });
      const extra = more === 1 ? ' ' + tr('One smaller effect was also significant (see the table).') : more ? ' ' + tr('{k} smaller effects were also significant (see the table).', { k: more }) : '';
      const sci = (act.length ? few : top ? [top] : []).map(e => tr('{t}: effect {e}{ut}, t({df}) = {tv}, {pp}', { t: nm(e), e: sig(e.effect), ut: x.ut, df: dfTxt(x.eff.dfResidual), tv: sig(e.t, 3), pp: P(e.p) })).join('; ');
      return [(sci ? R.sciLine(lead, `(${sci})`) : lead + '.') + extra];
    }
    if (!lenthShown(x)) return [tr('The effects on the mean of {m} could not be judged.', { m })];
    const L = x.len, sme = es.filter(e => Math.abs(e.effect) > L.sme), me = es.filter(e => Math.abs(e.effect) > L.me);
    const lead = sme.length ? tr('{list} stood out from the other effects on {m}', { list: joinNames(sme.map(nm), tr), m })
      : me.length ? tr('{list} passed the margin for a single effect, but no effect on {m} passed the margin for all the effects together', { list: joinNames(me.map(nm), tr), m })
        : tr('No effect on {m} stood out from the others', { m });
    return [R.sciLine(lead, tr("(Lenth's pseudo standard error {pse}{ut}; margin of error {me}{ut}, simultaneous margin of error {sme}{ut}, {lvl}%)", { pse: sig(L.pse), me: sig(L.me), sme: sig(L.sme), ut: x.ut, lvl: Math.round((L.level || 0.95) * 100) }))];
  }
  function surfaceWords(x, tr, P) {
    const { pr, m, ut } = x, c = pr.canonical, at = xs => xs.map((v, i) => x.names[i] + ' ' + sig(v)).join(', ');
    const fit = pr.lackOfFit || {}, r2 = sig(pr.r2, 3);
    const sci = fin(fit.F) ? tr('({o} model, R² = {r2}; lack of fit F({d1}, {d2}) = {F}, {pp})', { o: c === undefined ? tr('first-order') : tr('second-order'), r2, d1: dfTxt(fit.df), d2: dfTxt(fit.pureError.df), F: sig(fit.F, 3), pp: P(fit.p) })
      : tr('({o} model, R² = {r2})', { o: c === undefined ? tr('first-order') : tr('second-order'), r2 });
    if (c === undefined) {
      const s = pr.steepestAscent;
      const lead = Array.isArray(s) ? tr('{m} rose fastest along the direction {dir}, per unit of each factor', { m: R.cap1(m), dir: at(s) }) : tr('The fitted plane of {m} is flat', { m });
      return [R.sciLine(lead, sci)];
    }
    const v = { m, at: Array.isArray(c.stationary) ? at(c.stationary) : '', y: sig(c.stationaryValue), ut };
    const lead = c.nature === 'maximum' ? tr('The fitted surface of {m} has a maximum at {at}, where {m} is predicted to be {y}{ut}', v)
      : c.nature === 'minimum' ? tr('The fitted surface of {m} has a minimum at {at}, where {m} is predicted to be {y}{ut}', v)
        : c.nature === 'saddle' ? tr('The fitted surface of {m} has a saddle point at {at} ({y}{ut}): it rises one way and falls another, so no single setting gives the highest or lowest value', v)
          : tr('The fitted surface of {m} is a ridge: no single setting gives its highest or lowest value', v);
    return [R.sciLine(lead, sci)];
  }

  /* ---------------- the table ---------------- */
  function tableOf(x, tr) {
    const un = x.u ? ' (' + x.u + ')' : '';
    if (x.T === 'response_surface') return { head: [tr('Term'), tr('Coefficient'), tr('SE'), 't', 'P'], rows: (x.pr.coefficients || []).map(c => [termName(x, c.term, tr), sig(c.estimate), sig(c.se), sig(c.t, 3), fin(c.p) ? R.P.two(c.p, '', false) : '']) };
    const es = effectsOf(x);
    if (hasP(x)) return { head: [tr('Effect'), tr('Estimate{u}', { u: un }), tr('SE{u}', { u: un }), 't', 'P'], rows: es.map(e => [effectName(x, e.term, tr), sig(e.effect), sig(e.se), sig(e.t, 3), R.P.two(e.p, '', false)]) };
    return { head: [tr('Effect'), tr('Estimate{u}', { u: un })].concat(lenthShown(x) ? [tr('Stands out')] : []), rows: es.map(e => [effectName(x, e.term, tr), sig(e.effect)].concat(lenthShown(x) ? [beyond(x, e, tr)] : [])) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  /* the half-normal plot (Daniel 1959): each effect's absolute size against its half-normal score, the engine's own scores; Lenth's margins as two
     dashed lines, each named once at its top; the effects beyond the margin (or the largest three) named by their letters, the legend saying which */
  function halfNormalOf(x, tr, C, th, w, h) {
    const hn = (x.hn || []).filter(q => fin(q.abs) && fin(q.q));
    if (hn.length < 2) return null;
    const L = lenthShown(x) ? x.len : null, xmax = Math.max(...hn.map(q => q.abs), L ? L.sme : 0) * 1.08 || 1, ymax = Math.max(...hn.map(q => q.q)) * 1.08 || 1;
    const nm = t => effectName(x, t, tr);
    const r = C.scatter(hn.map(q => ({ x: q.abs, y: q.q, tip: nm(q.term) + ': ' + sig(q.abs) + x.ut })), th, w, h, { xDomain: [0, xmax], yDomain: [0, ymax], xTitle: x.u ? tr('Absolute effect ({u})', { u: x.u }) : tr('Absolute effect'), yTitle: tr('Half-normal score'), margin: { l: 60 } });
    const right = r.x(xmax), top = r.y(ymax), base = r.y(0), esc = C.esc;
    let s = '';
    if (L) {
      const lx = [r.x(L.me), r.x(L.sme)], near = Math.abs(lx[1] - lx[0]) < 34;
      [['ME', lx[0], 0], ['SME', lx[1], near ? 14 : 0]].forEach(([t, px, dy]) => {
        s += `<line x1="${r1(px)}" x2="${r1(px)}" y1="${r1(base)}" y2="${r1(top)}" stroke="${th.muted}" stroke-width="1.2" stroke-dasharray="4 3"/>`;
        const end = px + 34 > right, tx = end ? px - 3 : px + 3;
        s += `<text x="${r1(tx)}" y="${r1(top + 11 + dy)}" text-anchor="${end ? 'end' : 'start'}" fill="${th.muted}" font-size="11">${esc(t)}</text>`;
      });
    }
    for (const q of labelled(x)) {
      const px = r.x(q.abs), py = r.y(q.q), lab = String(q.term || ''), end = px + 8 + 7 * lab.length > right;
      s += `<text x="${r1(end ? px - 7 : px + 7)}" y="${r1(py + 4)}" text-anchor="${end ? 'end' : 'start'}" fill="${th.ink}" font-size="11">${esc(lab)}</text>`;
    }
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  /* the effects named on the half-normal plot: those beyond Lenth's ME, else the largest three; the legend decodes each (fix round 1) */
  function labelled(x) {
    const hn = (x.hn || []).filter(q => fin(q.abs) && fin(q.q)), L = lenthShown(x) ? x.len : null;
    const big = hn.slice().sort((a, b) => b.abs - a.abs), named = L ? big.filter(q => q.abs > L.me) : [];
    return named.length ? named : big.slice(0, 3);
  }
  /* the fitted value of the engine's own coefficients at a point (b0 + sum b_i x_i + sum b_ii x_i^2 + sum b_ij x_i x_j): drawing only */
  function fitted(x) {
    const co = Object.fromEntries((x.pr.coefficients || []).map(c => [c.label, c.estimate])), k = x.coding.length;
    return pt => { let v = co.b0 || 0; for (let i = 0; i < k; i++) { v += (co['b' + (i + 1)] || 0) * pt[i]; for (let j = i; j < k; j++) v += (co['b' + (i + 1) + (j + 1)] || 0) * pt[i] * pt[j]; } return v; };
  }
  /* marching squares: the segments where the surface crosses level z, over a grid of values f[i][j] at (xs[i], ys[j]) */
  function contour(f, xs, ys, z) {
    const segs = [];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const P = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]], v = [f[i][j], f[i + 1][j], f[i + 1][j + 1], f[i][j + 1]].map(q => q - z), pts = [];
      for (let e = 0; e < 4; e++) { const a = e, b = (e + 1) % 4; if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); pts.push([P[a][0] + t * (P[b][0] - P[a][0]), P[a][1] + t * (P[b][1] - P[a][1])]); } }
      if (pts.length === 2) segs.push(pts); else if (pts.length === 4) segs.push([pts[0], pts[1]], [pts[2], pts[3]]);
    }
    return segs;
  }
  function surfaceOf(x, tr, C, th, w, h) {
    const k = x.coding.length; if (k < 2 || !Array.isArray(x.pr.coefficients)) return null;
    const [a, b] = x.coding, mid = x.coding.map(c => (c.low + c.high) / 2), F = fitted(x), G = 40;
    if (!(a.high > a.low) || !(b.high > b.low)) return null;
    const xs = Array.from({ length: G + 1 }, (_, i) => a.low + (a.high - a.low) * i / G), ys = Array.from({ length: G + 1 }, (_, j) => b.low + (b.high - b.low) * j / G);
    const f = xs.map(u => ys.map(v => { const pt = mid.slice(); pt[0] = u; pt[1] = v; return F(pt); }));
    const all = f.flat(), lo = Math.min(...all), hi = Math.max(...all);
    const r = C.scatter([], th, w, h, { xDomain: [a.low, a.high], yDomain: [b.low, b.high], xTitle: String(a.name), yTitle: String(b.name), margin: { l: 64 } });
    const esc = C.esc, xl = r.x(a.low), xr = r.x(a.high), yt = r.y(b.high), yb = r.y(b.low);
    /* each contour's label where its box (about 6.2 px a character, 13 px high, 2 px spare) covers no other label, no run's dot, the stationary
       point and stays inside the plot area; tried from the middle segment outwards; a contour with no free place is left unlabelled (fix round 1) */
    const taken = [], st0 = x.pr.canonical && Array.isArray(x.pr.canonical.stationary) ? x.pr.canonical.stationary : null;
    const blocks = (x.points || []).filter(pt => fin(pt[0]) && fin(pt[1])).map(pt => [r.x(pt[0]), r.y(pt[1]), 5]).concat(st0 && fin(st0[0]) && fin(st0[1]) ? [[r.x(st0[0]), r.y(st0[1]), 8]] : []);
    const free = (bx) => bx.x0 >= xl + 1 && bx.x1 <= xr - 1 && bx.y0 >= yt + 1 && bx.y1 <= yb - 1 && !taken.some(t => bx.x0 < t.x1 && t.x0 < bx.x1 && bx.y0 < t.y1 && t.y0 < bx.y1)
      && !blocks.some(([cx, cy, rr]) => cx + rr > bx.x0 && cx - rr < bx.x1 && cy + rr > bx.y0 && cy - rr < bx.y1);
    let s = '';
    if (hi > lo) for (const z of C.ticks(lo, hi, 7).values.filter(z => z > lo && z < hi)) {
      const segs = contour(f, xs, ys, z); if (!segs.length) continue;
      s += `<path d="${segs.map(([p, q]) => `M${r1(r.x(p[0]))},${r1(r.y(p[1]))}L${r1(r.x(q[0]))},${r1(r.y(q[1]))}`).join('')}" fill="none" stroke="${th.series[0]}" stroke-width="1.5"/>`;
      const word = String(Number(z.toPrecision(6))).replace('-', '\u2212'), half = (word.length * 6.2 + 4) / 2, mid = Math.floor(segs.length / 2);
      const order = segs.map((_, i) => i).sort((i, j) => Math.abs(i - mid) - Math.abs(j - mid));
      for (const i of order) {
        const [p, q] = segs[i], mx = r.x((p[0] + q[0]) / 2), my = r.y((p[1] + q[1]) / 2), bx = { x0: mx - half, x1: mx + half, y0: my - 8.5, y1: my + 6.5 };
        if (!free(bx)) continue;
        taken.push(bx);
        s += `<text x="${r1(mx)}" y="${r1(my + 4)}" text-anchor="middle" fill="${th.ink}" font-size="10.5" stroke="${th.surface}" stroke-width="3" paint-order="stroke">${esc(word)}</text>`;
        break;
      }
    }
    for (const pt of x.points || []) if (fin(pt[0]) && fin(pt[1])) s += `<circle cx="${r1(r.x(pt[0]))}" cy="${r1(r.y(pt[1]))}" r="3" fill="${th.muted}" stroke="${th.surface}" stroke-width="1"/>`;
    const st = x.pr.canonical && Array.isArray(x.pr.canonical.stationary) ? x.pr.canonical.stationary : null;
    if (st && st[0] >= a.low && st[0] <= a.high && st[1] >= b.low && st[1] <= b.high) { const px = r.x(st[0]), py = r.y(st[1]);
      s += `<path d="M${r1(px - 6)},${r1(py)}H${r1(px + 6)}M${r1(px)},${r1(py - 6)}V${r1(py + 6)}" stroke="${th.ink}" stroke-width="2"/>`; }
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  function capOf(x, tr) {
    const n = x.n;
    if (x.T === 'response_surface') {
      const [a, b] = x.names, st = x.pr.canonical && Array.isArray(x.pr.canonical.stationary) ? x.pr.canonical.stationary : null;
      const y = x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : '');
      return tr('Contours of the fitted {y} over {a} and {b}', { y: R.lowName(y), a, b }) + (x.names.length > 2 ? tr(', the other factors at the middle of their settings') : '') + '. '
        + tr('Each dot is one run (n = {n} runs).', { n }) + (st ? ' ' + tr('The cross marks the stationary point.') : '');
    }
    const legend = labelled(x).slice().sort((a, b) => String(a.term).length - String(b.term).length || String(a.term).localeCompare(String(b.term))).map(q => String(q.term || '') + ': ' + effectName(x, q.term, tr, true)).join('; ');
    return tr('Half-normal plot of the {k} effects on {m} (n = {n} runs). Each dot is one effect; {legend}.', { k: (x.hn || []).length, m: x.m, n, legend })
      + (lenthShown(x) ? ' ' + tr("Dashed lines: Lenth's margin of error (ME) and simultaneous margin of error (SME), {lvl}%.", { lvl: Math.round((x.len.level || 0.95) * 100) }) : '');
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    return x.T === 'response_surface' ? surfaceOf(x, tr, C, th, w, h) : halfNormalOf(x, tr, C, th, w, h);
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 320);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = noteLines(x, tr), eqP = q => R.P.eq(q, '', false);
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* how the design was analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    const L = lenthShown(x);
    if (x.T === 'factorial_effects') return hasP(x) ? tr('Every effect and interaction of a two-level factorial, each tested by a t test on the error of the replicate runs ({d} df)', { d: dfTxt(x.eff.dfResidual) })
      : tr("Every effect and interaction of a two-level factorial, judged by Lenth's method, as no run was repeated");
    if (x.T === 'lenth') return hasP(x) ? tr('Every effect and interaction of a two-level factorial, each tested by a t test on the error of the repeated runs ({d} df)', { d: dfTxt(x.eff.dfResidual) })
      : tr("Lenth's method (Lenth 1989): the effects judged against the margins set by their pseudo standard error, as no run was repeated");
    if (x.T === 'response_surface') return x.pr.canonical === undefined ? tr('First-order model of the response surface by least squares, with the direction of steepest ascent')
      : tr('Second-order model of the response surface by least squares, with its canonical analysis');
    const main = x.T === 'plackett_burman' ? tr('Main effects of a Plackett-Burman design') : tr('Main effects of a two-level fractional factorial');
    return hasP(x) ? tr('{w}, each tested by a t test on the runs left over ({d} df)', { w: main, d: dfTxt(x.eff.dfResidual) }) : L ? tr("{w}, judged by Lenth's method, as no runs were left over", { w: main }) : main;
  }
  /* the aliases a fraction's runs give: a main effect that is the same contrast as an interaction (+1 or -1 in the alias matrix) */
  function aliasWords(x, tr) {
    const M = x.pr.aliasMatrix; if (!rec(M)) return '';
    const by = new Map();
    for (const [k, v] of Object.entries(M)) { if (Math.abs(Math.abs(v) - 1) > 1e-9) continue; const [row, pair] = k.split('.'); if (!by.has(row)) by.set(row, []); by.get(row).push((v < 0 ? '−' : '') + pair); }
    return [...by].map(([row, list]) => (row === 'I' ? 'I' : row) + ' = ' + list.join(' = ')).join('; ');
  }
  const partialMost = x => { const M = rec(x.pr.aliasMatrix) ? Object.values(x.pr.aliasMatrix) : []; const v = M.filter(q => Math.abs(q) > 1e-9 && Math.abs(Math.abs(q) - 1) > 1e-9).map(Math.abs); return v.length ? Math.max(...v) : NaN; };
  /* one minus sign style: a setting typed as a number with a hyphen is shown with U+2212, as every other number (fix round 1) */
  const minus = v => (NUMERIC.test(String(v)) ? String(v).trim().replace(/^-/, '−') : String(v));
  const plainCoded = c => NUMERIC.test(String(c.low)) && NUMERIC.test(String(c.high)) && Number(c.low) === -1 && Number(c.high) === 1;
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), rows = [[tr('Test'), how(x, tr)]], { pr } = x;
    /* a two-level factor's coding only when its settings are not already -1 and +1 (fix round 1) */
    for (const c of x.coding) if (!twoLevel(x.T) || !plainCoded(c)) rows.push([c.letter + ', ' + bare(c.name), twoLevel(x.T) ? tr('−1 = {lo}, +1 = {hi}', { lo: minus(c.low), hi: minus(c.high) }) : tr('{k} settings, {lo} to {hi}', { k: c.levels, lo: sig(c.low), hi: sig(c.high) })]);
    if (twoLevel(x.T)) rows.push([tr('Effect'), tr('Mean at +1 minus mean at −1 (twice the regression coefficient)')]);
    if (hasP(x) && fin(x.eff.sigma)) rows.push([tr('Residual SD'), sig(x.eff.sigma) + x.ut + ' (' + dfTxt(x.eff.dfResidual) + ' df)']);
    if (lenthShown(x)) {
      const L = x.len;
      rows.push([tr("Lenth's s₀"), sig(L.s0) + x.ut], [tr('Pseudo standard error (PSE)'), sig(L.pse) + x.ut], [tr('Degrees of freedom'), dfTxt(L.df)],
        [tr('Margin of error (ME)'), sig(L.me) + x.ut], [tr('Simultaneous margin of error (SME)'), sig(L.sme) + x.ut], [tr('Level'), Math.round((L.level || 0.95) * 100) + '%']);
    }
    if (x.T === 'fractional_factorial') {
      if (fin(pr.resolution)) rows.push([tr('Resolution'), ROMAN[pr.resolution] || String(pr.resolution)]);
      const al = aliasWords(x, tr); if (al) rows.push([tr('Aliases'), al]);
    }
    if ((x.T === 'fractional_factorial' || x.T === 'plackett_burman') && fin(partialMost(x))) rows.push([tr('Largest partial alias'), sig(partialMost(x), 3)]);
    if (x.T === 'response_surface') {
      const l = pr.lackOfFit || {}, c = pr.canonical;
      rows.push([tr('R²'), sig(pr.r2, 4)], [tr('Residual SD'), sig(pr.sigma) + x.ut + ' (' + dfTxt(pr.dfResidual) + ' df)']);
      if (fin(l.F)) rows.push([tr('Lack of fit'), 'F(' + dfTxt(l.df) + ', ' + dfTxt(l.pureError.df) + ') = ' + sig(l.F, 4) + ', ' + R.P.text(l.p, '', false)]);
      if (l.pureError && fin(l.pureError.ss)) rows.push([tr('Pure error'), tr('sum of squares {s} on {d} df', { s: sig(l.pureError.ss), d: dfTxt(l.pureError.df) })]);
      if (c) {
        rows.push([tr('Eigenvalues'), (c.eigenvalues || []).map(v => sig(v)).join(', ')]);
        if (Array.isArray(c.stationary)) rows.push([tr('Stationary point'), c.stationary.map((v, i) => x.names[i] + ' ' + sig(v)).join(', ')], [tr('Predicted at the stationary point'), sig(c.stationaryValue) + x.ut]);
      }
      if (Array.isArray(pr.steepestAscent)) rows.push([tr('Direction of steepest ascent'), pr.steepestAscent.map((v, i) => x.names[i] + ' ' + sig(v, 3)).join(', ')]);
    }
    rows.push([tr('Units counted'), trn(x.n, '1 run', '{n} runs')], [tr('Significance level'), String(x.alpha)]);
    const t = tableOf(x, tr);
    return { data: [el('h3', { text: x.T === 'response_surface' ? tr('Coefficients') : tr('Effects') }), tableEl(el, t)], test: [el('h3', { text: tr('Test') }), kv(rows)],
      entered: trn(p.result.data.entered || x.n, '1 run', '{n} runs'), analysed: trn(x.n, '1 run', '{n} runs'), unit: tr('Run') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups: r.input.groups }, pr, c.test, c.alpha || 0.05, r.unit || {}, r.robustness || []);
    x.mm = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  const METHOD = {
    factorial_effects: (x, tr) => (hasP(x) ? tr('two-level factorial model of every effect and interaction, tested on the error of the replicate runs (Montgomery 2017)')
      : tr("two-level factorial model of every effect and interaction, judged by Lenth's method (Lenth 1989) and the half-normal plot (Daniel 1959)")),
    lenth: (x, tr) => (hasP(x) ? tr('two-level factorial model of every effect and interaction, tested on the error of the repeated runs (Montgomery 2017), with the half-normal plot (Daniel 1959)')
      : tr("Lenth's method for two-level designs with no repeated runs (Lenth 1989), with the half-normal plot (Daniel 1959)")),
    fractional_factorial: (x, tr) => (hasP(x) ? tr('main-effects model of a two-level fractional factorial design, with its resolution and aliases (Box, Hunter and Hunter 2005)')
      : tr("main-effects model of a two-level fractional factorial design, with its resolution and aliases (Box, Hunter and Hunter 2005), judged by Lenth's method (Lenth 1989)")),
    plackett_burman: (x, tr) => (hasP(x) ? tr('main-effects model of a Plackett-Burman screening design (Plackett and Burman 1946)')
      : tr("main-effects model of a Plackett-Burman screening design (Plackett and Burman 1946), judged by Lenth's method (Lenth 1989)")),
    response_surface: (x, tr) => (x.pr.canonical === undefined ? tr('first-order response surface model by least squares, with the path of steepest ascent (Box and Wilson 1951)')
      : tr('second-order response surface model by least squares, with its canonical analysis (Box and Wilson 1951; Box and Draper 2007)')),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), P = q => R.P.eq(q, '', false);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [tr('{k} runs were left out because a value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich, tr } = kit, x = ofReport(c, kit), v = { k: x.coding.length, names: joinNames(x.names, tr), n: x.n + x.left, m: x.mm.name, res: fin(x.pr.resolution) ? ROMAN[x.pr.resolution] || String(x.pr.resolution) : '' };
      const design = x.T === 'response_surface' ? 'A response surface design in {k} numeric factors ({names}) was run in {n} runs. '
        : x.T === 'plackett_burman' ? 'A Plackett-Burman design in {k} factors ({names}), each at two settings, was run in {n} runs. '
          : x.T === 'fractional_factorial' ? (v.res ? 'A two-level fractional factorial design of resolution {res} in {k} factors ({names}) was run in {n} runs. ' : 'A two-level fractional factorial design in {k} factors ({names}) was run in {n} runs. ')
            : 'A two-level factorial design in {k} factors ({names}) was run in {n} runs. ';
      return rich(design + '{m} was measured in each run.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} runs had a value and were used; the others are described in the supplementary information.', { used: x.n, all: x.n + x.left }) : tr('All {n} runs had a value and were used.', { n: x.n });
    },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: capOf(x, kit.tr) }; },
    /* the run is the unit (registry.js reportDoc unitSentence); how each factor was coded */
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), base = tr('Each run was one unit of analysis ({n} runs).', { n: x.n });
      return base + ' ' + (twoLevel(x.T) ? tr('Each factor was coded −1 at its low setting and +1 at its high setting: {list}.', { list: x.coding.map(q => tr('{f} {lo} and {hi}', { f: bare(q.name), lo: minus(q.low), hi: minus(q.high) })).join('; ') })
        + ' ' + tr('Each effect is the mean at +1 minus the mean at −1 (twice the regression coefficient).')
        : tr('The factors were analysed in their own units, as entered.'));
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return kit.tr('{k} factors; {n} runs, the run the unit.', { k: x.coding.length, n: x.n }); },
    /* the words for one unit in the report's own sentences: a run, never the subjects of the plan (report-writer.js context) */
    unitWords(c, kit) { return { one: kit.tr('run'), many: kit.tr('runs') }; },
    /* the exact method and its reference in Methods (brief of job stats-g3-s2) */
    methodName(c, kit) { const x = ofReport(c, kit); return (METHOD[c.test] || (() => nameOf(c.test, kit.tr)))(x, kit.tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const shape = x.T === 'response_surface' ? tr('The model assumes the errors are normally distributed with similar spread at every setting')
        : hasP(x) ? tr('The t tests assume the errors are normally distributed with similar spread in every run')
          : tr("Lenth's method assumes that most effects are zero and the errors are normally distributed");
      return [row(tr('Independence'), tr('{n} runs; each run is one unit, and the runs are taken as independent of each other', { n: x.n })), row(tr('Shape of the data'), shape)]
        .concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), L = x.len, pr = x.pr;
      if (x.T === 'response_surface') {
        const cn = pr.canonical, out = [row(tr('R²'), sig(pr.r2, 4))];
        if (cn && Array.isArray(cn.stationary)) out.push(row(tr('Stationary point'), cn.stationary.map((v, i) => x.names[i] + ' ' + sig(v)).join(', ') + '; ' + tr('predicted {y}{ut}', { y: sig(cn.stationaryValue), ut: x.ut })));
        if (cn) out.push(row(tr('Eigenvalues'), (cn.eigenvalues || []).map(v => sig(v)).join(', ')));
        return out;
      }
      if (hasP(x)) return fin(x.eff.sigma) ? [row(tr('Residual SD'), sig(x.eff.sigma) + x.ut + ' (' + dfTxt(x.eff.dfResidual) + ' df)')] : [];
      return lenthShown(x) ? [row(tr("Lenth's margins"), tr('PSE {pse}{ut}; ME {me}{ut}; SME {sme}{ut}', { pse: sig(L.pse), me: sig(L.me), sme: sig(L.sme), ut: x.ut }))] : [];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, 0.05, r.unit || {}, r.robustness || []);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 320 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 320) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="320"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'doe', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);

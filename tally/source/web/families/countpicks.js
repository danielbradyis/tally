// A rate of events and interaction on the additive scale, each with columns picked on the "You chose" page (job stats-g13-s1, 10 Dec 2026; rows 13.5
// and 13.16 of docs/STATS-PROGRESS.md), each picked from the list (listOnly); the measurement is the sheet's marked measurement column.
//   poissonrate  the count of events (the measurement) over the amount observed (designTime: time, area or volume, its own column; never assumed):
//                the total count with its exact (Garwood 1936) 95% CI and the rate per unit of the amount, as R poisson.test; engine door poissonrate
//   reri         a yes or no outcome (the measurement), two yes-or-no exposures (designFactors, exactly 2) and up to 20 number covariates
//                (reriCovariates): the logistic model with both exposures and their product, then RERI, the attributable proportion and the synergy
//                index with delta-method 95% CIs (Hosmer and Lemeshow 1992; Knol and VanderWeele 2012), and the multiplicative interaction; engine door reri
// The hand-over (handover.js g13Rate, g13Reri) reads the sheet. Numbers come only from the engine; the figures draw the engine's numbers and the values
// read. Every name from a file reaches an SVG escaped. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['poissonrate', 'reri'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { poissonrate: 'Rate of events (exact Poisson)', reri: 'Interaction on the additive scale (RERI)' };
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/, COV_MOST = 20;
  const YES = ['yes', '1', 'true'], NO = ['no', '0', 'false'];
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  /* four significant figures, a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const ynOf = t => { const s = String(t == null ? '' : t).trim().toLowerCase(); return YES.includes(s) ? 1 : NO.includes(s) ? 0 : -1; };
  /* the engine's refusals, under codes the adapter words (engine-adapter.js REASON_WORDS) */
  const REASONS = {
    poissonrate: { bad_counts: 'rate_count_not_whole', bad_time: 'rate_amount_not_positive', count_too_large_for_exact: 'rate_count_too_large' },
    reri: { cell_empty: 'reri_cell_empty', separation: 'reri_separation', fit_not_converged: 'reri_not_converged', too_few_rows: 'reri_too_few_rows', too_many_covariates: 'reri_too_many_covariates',
      outcome_not_0_or_1: 'reri_not_yes_no', exposure_not_0_or_1: 'reri_not_yes_no' },
  };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const many = id === 'poissonrate' && Array.isArray(input.units) && input.units.length >= 2;
    /* 2 or more units: the unit lists, so the engine also gives the overdispersed intervals (G13-E1); the totals, count and exact interval are the same */
    const data = id === 'poissonrate' ? (many ? { events: input.units.map(u => u.events), time: input.units.map(u => u.time) } : { events: input.events, time: input.time })
      : Object.assign({ outcome: input.outcome, a: input.a, b: input.b }, rec(input.covariates) ? { covariates: input.covariates } : {});
    const primary = Object.assign(await call(A, id, data, { level: 0.95 }), { test: id }), q = primary.result, map = REASONS[id] || {};
    if (q && q.ok === false && map[q.reason]) primary.result = Object.assign({}, q, { reason: map[q.reason], engineReason: q.reason });
    /* 2 or more units: do they share one rate? The engine's Pearson dispersion test on the unit totals (ruling of 10 Dec 2026, point 6), kept with the
       rate so every page that shows the rate shows it */
    else if (id === 'poissonrate' && q && q.ok && Array.isArray(input.units) && input.units.length >= 2) {
      const d = await call(A, 'poissondispersion', { events: input.units.map(u => u.events), time: input.units.map(u => u.time) });
      primary.result = Object.assign({}, q, { dispersion: d.result || { ok: false, reason: d.reason || 'not_in_engine_front_door' } });
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'poissonrate') return fin(input.events) && fin(input.time) && Array.isArray(input.units) ? null : 'test_not_in_adapter';
    return Array.isArray(input.outcome) && Array.isArray(input.a) && Array.isArray(input.b) ? null : 'test_not_in_adapter';
  }
  /* what the adapter's result keeps: one value per unit for the Result page's counts and figure (a rate: each unit's own count over its own amount;
     RERI: each unit's outcome, 1 or 0) */
  function input(b) {
    const q = b.input, nm = (b.unit && b.unit.design && b.unit.design.measure) || '';
    if (b.id === 'poissonrate') return { groups: [{ name: nm, values: q.units.map(u => u.events / u.time) }], missing: [{ name: nm, count: 0 }] };
    return { groups: [{ name: nm, values: q.outcome.slice() }], missing: [{ name: nm, count: 0 }] };
  }
  /* a unit's rows added up by the hand-over: the page never averages them again */
  function perUnit(id, x) {
    if (id === 'poissonrate' && rec(x) && Array.isArray(x.units) && x.units.length && fin(x.rowsRead)) return Math.max(1, x.rowsRead / x.units.length);
    return 1;
  }
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => (id === 'poissonrate' ? tr('Rate of events with its exact 95% CI') : tr('RERI, the attributable proportion and the synergy index, each with its 95% CI'));
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('No test: an estimate with its 95% CI'), comparisons: id === 'poissonrate' ? tr('No comparison') : tr('The two exposures together against each alone') });
  const ASKS = ['rate_amount_missing', 'reri_two_exposures', 'reri_covariate_missing', 'design_roles_repeat'];
  const asks = code => ASKS.includes(code);
  /* the rate keeps its level with the count's interval (basic.mjs poissonrate), RERI at the top */
  const plannedAs = (an, pr) => { const lv = pr && (an && an.id === 'poissonrate' ? pr.count && pr.count.level : pr.level); return !!pr && pr.ok === true && !!an && pr.analysis === an.id && Math.abs(lv - 0.95) < 1e-9; };

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, idc = w.id, c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => j !== y && j !== idc && nm(j));
    /* no other column to choose: never listed as a test that can run, so a sheet of one column keeps its plain page (tests/j6-110.test.mjs) */
    if (!cand.length) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const list = v => (Array.isArray(v) ? v.map(at).filter(j => j !== undefined) : []);
    const picked = id === 'poissonrate' ? [at(c.designTime)].filter(j => j !== undefined) : list(c.designFactors), covs = id === 'reri' ? list(c.reriCovariates) : [];
    const left = new Map(), rows = [];
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      const read = [y, ...picked, ...covs];
      if (read.concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;
      const lab = (left.get(r) || []).find(q => (q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc)));
      const mk0 = [y].concat(idc >= 0 ? [idc] : []).map(j => X.mark(t, r, j)).find(Boolean), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const full = read.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? cell(y, r) : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null,
        at: picked.map(j => cell(j, r)), cov: covs.map(j => cell(j, r)) });
    }
    const live = rows.filter(q => !q.mark && q.value !== '');
    const factors = cand.map(j => { const v = live.map(q => cell(j, q.row)).filter(Boolean), u = [...new Set(v)];
      return { name: nm(j), levels: u, numeric: u.length > 0 && u.every(x => NUMERIC.test(x)), positive: u.length > 0 && u.every(x => NUMERIC.test(x) && Number(x) > 0), yn: u.length > 0 && u.every(x => ynOf(x) >= 0) }; });
    const head = X.header(t, y);
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: '', factors, chosen: picked.map(nm), covariates: covs.map(nm), unitCol: idc >= 0 ? nm(idc) : '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  /* the problems of what is picked, each tied to its field: [[field key ('' for the count), words]]; none before anything is picked */
  function problems(d, id, tr) {
    const out = [], live = d.rows.filter(r => !r.mark && r.value !== ''), f = n => d.factors.find(q => q.name === n);
    if (id === 'poissonrate') {
      if (!d.chosen.length) return out;
      const q = f(d.chosen[0]);
      if (q && !q.positive) out.push(['amount', tr('{f} needs a number above 0 in every row.', { f: d.chosen[0] })]);
      if (live.some(r => !(NUMERIC.test(r.value) && Number.isInteger(Number(r.value)) && Number(r.value) >= 0))) out.push(['', tr('Each count must be a whole number of 0 or more.')]);
      return out;
    }
    const k = d.chosen.length;
    if (!k && !d.covariates.length) return out;
    if (k !== 2) out.push(['', tr('Choose exactly 2 exposures.')]);
    for (const n of d.chosen) { const q = f(n); if (q && (!q.yn || q.levels.length < 2)) out.push([n, tr('{f} needs both yes and no.', { f: n })]); }
    const twice = n => d.factors.filter(q => q.name === n).length > 1;
    for (const n of d.chosen) if (twice(n)) out.push([n, tr('More than one column is headed {f}.', { f: n })]);
    for (const n of d.covariates) { const q = f(n);
      if (d.chosen.includes(n)) out.push([n, tr('{f} is already an exposure.', { f: n })]);
      else if (twice(n)) out.push([n, tr('More than one column is headed {f}.', { f: n })]);
      else if (q && !q.numeric) out.push([n, tr('{f} has values that are not numbers.', { f: n })]);
      else if (q && q.levels.length === 1) out.push([n, tr('{f} has the same value in every row, so there is nothing to adjust for.', { f: n })]);
      else if (q && q.levels.every(v => Number.isInteger(Number(v))) && q.levels.length >= 3 && q.levels.length <= 10) out.push([n, tr('{f} holds only {k} whole numbers, which the model would read as a straight line.', { f: n, k: q.levels.length })]); }
    if (d.covariates.length > COV_MOST) out.push(['', tr('Choose at most {n} covariates.', { n: COV_MOST })]);
    if (live.some(r => ynOf(r.value) < 0)) out.push(['', tr('Each outcome must be yes or no.')]);
    return out;
  }
  /* each problem's check row has an id of its own words, so a new problem in an old row's place is announced (as families/pickedcols.js) */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'cp-chk-' + h.toString(36); };
  function screen(d, an, { tr, el }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]);
    const general = bad.find(b => !b[0]), errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    const errOf = (n, set) => { const b = bad.find(q => q[0] === n) || (set.includes(n) ? general : null); return b ? b[2] : null; };
    const boxes = (save, field, legend, set, list) => el('fieldset', {}, el('legend', { text: legend }),
      list.map(q => el('label', { class: 'doef' },
        el('input', { type: 'checkbox', 'data-field': field, 'data-col': q.name, checked: set.includes(q.name) ? true : null, 'aria-invalid': errOf(q.name, set) ? 'true' : null, 'aria-describedby': errOf(q.name, set),
          onchange: e => { const fs = e.currentTarget.closest('fieldset'); save({ [field]: [...fs.querySelectorAll('input[data-field="' + field + '"]')].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }),
        ' ', el('span', { text: q.name }))));
    const more = save => {
      if (id === 'poissonrate') {
        const aErr = errKey('amount');
        return el('div', { 'data-design': 'rate' },
          el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Amount observed') }), ' ',
            el('select', { 'aria-label': tr('Amount observed'), 'data-field': 'designTime', 'aria-invalid': aErr ? 'true' : null, 'aria-describedby': aErr, onchange: e => save({ designTime: e.currentTarget.value || null }) },
              [el('option', { value: '', text: tr('Choose a column') })].concat(d.factors.filter(q => q.numeric).map(q => el('option', { value: q.name, text: q.name, selected: d.chosen[0] === q.name ? true : null })))))));
      }
      return el('div', { 'data-design': 'reri' }, boxes(save, 'designFactors', tr('Exposures'), d.chosen, d.factors.filter(q => q.yn)),
        boxes(save, 'reriCovariates', tr('Covariates'), d.covariates, d.factors.filter(q => q.numeric && !d.chosen.includes(q.name))));   /* a 0 or 1 column may be a covariate too, once it is not an exposure */
    };
    const k = d.chosen.length, ready = id === 'poissonrate' ? k === 1 : k === 2;
    const nUnits = d.unitCol ? new Set(live.map(r => r.id)).size : live.length;
    const heads = id === 'poissonrate' ? [tr('Count'), tr('Amount observed'), tr('Units'), tr('Rows')] : [tr('Outcome'), tr('Exposures'), tr('Covariates'), tr('Rows')];
    const cells = id === 'poissonrate' ? [d.measureCol, d.chosen[0] || '', String(nUnits), String(live.length)] : [d.measureCol, d.chosen.join(', '), d.covariates.join(', ') || tr('None'), String(live.length)];
    const okLine = id === 'poissonrate' ? tr('Amount observed: {f}', { f: d.chosen[0] }) : tr('Exposures: {f}', { f: d.chosen.join(', ') });
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready && !bad.length ? [[true, okLine]] : bad.map(b => [false, b[1], b[2]]))
        .concat(id === 'reri' && d.unitCol ? [[nUnits === live.length, tr('One row per {u}', { u: bare(d.unitCol) })]] : [])
        .concat(id === 'poissonrate' ? [[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]] : [[live.length > 0 && live.every(r => ynOf(r.value) >= 0), tr('Outcome yes or no')]]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return Object.assign(facts(D, Rs.primary.result, Rs.primary.test, H, D.groups || []), { s: kit && kit.PL ? kit.PL().subj((p.plan && p.plan.answers) || {}) : null });
  }
  function facts(D, pr, T, unit, groups) {
    const g = (unit && unit.design) || {};
    return { D, pr, T, unit: unit || {}, g, groups, m: R.lowName(bare(D.measure || g.measure || '')), amount: bare(g.amount || ''), au: unitIn(g.amount || ''), n: unit && fin(unit.n) ? unit.n : 0,
      ex: (g.exposures || []).map(bare), cov: (g.covariates || []).map(bare), cells: Array.isArray(g.cells) ? g.cells : [],
      disp: pr && rec(pr.dispersion) && pr.dispersion.ok === true ? pr.dispersion : null, dispNo: pr && rec(pr.dispersion) && pr.dispersion.ok === false ? pr.dispersion.reason : '' };
  }
  /* the units' words: the plan's subjects on the Result page, the Report's own units there, else plain units */
  const oneMany = (x, tr) => ({ one: (x.s && x.s.one) || tr('unit'), many: (x.s && x.s.many) || tr('units') });
  /* the overdispersed interval (quasi-Poisson, t on units minus 1 df) stands in for the exact one when the dispersion test says the units differ (P below 0.05) */
  const adj = x => { const q = x.T === 'poissonrate' && x.disp && x.disp.test.p < 0.05 && x.pr.quasiPoisson; return q && Array.isArray(q.rate.ciT) && q.rate.ciT.every(fin) ? q : null; };
  const rateCi = x => (adj(x) ? adj(x).rate.ciT : x.pr.rate.ci);
  const ci = (c, tr, f = sig) => (hasCi(c) ? tr('95% CI {lo} to {hi}', { lo: f(c[0]), hi: f(c[1]) }) : '');
  /* the rate's unit: per day, per mL; with no unit in the amount's title, per unit of the amount */
  const perWords = (x, tr) => (x.au ? tr('per {u}', { u: x.au }) : tr('per unit of {a}', { a: R.lowName(x.amount) }));
  /* the engine's cautions, in words, for the page, the details and the report alike */
  /* the dispersion line (2 or more units), said first wherever the rate is shown (ruling of 10 Dec 2026, point 6) */
  function dispLine(x, tr, pOf) {
    const u = oneMany(x, tr), d = x.disp;
    if (!d) return x.n >= 2 && x.dispNo === 'no_events' ? tr('No events were recorded, so the rates of the {many} could not be compared.', u) : '';
    const v = Object.assign({ c: sig(d.test.value, 3), df: d.test.df, p: pOf(d.test.p) }, u);
    const sg = d.test.p < 0.05, t = tr('Pearson’s dispersion test, χ²({df}) = {c}, P = {p}', v);
    return R.P.bound((sg ? (adj(x) ? tr('The rates differed between the {many} ({t}), so the 95% CI of the rate is widened to allow for it.', Object.assign({ t }, u)) : tr('The rates differed between the {many} ({t}), so the 95% CI of the pooled rate, which assumes one shared rate, is too narrow.', Object.assign({ t }, u)))
      : tr('The rates did not differ significantly between the {many} ({t}).', Object.assign({ t }, u)))) + (Array.isArray(d.warnings) && d.warnings.includes('small_expected') ? ' ' + tr('Some {many} were expected to have fewer than 1 event, so this P is approximate.', u) : '');
  }
  function cautions(x, tr) {
    const out = [], u = oneMany(x, tr);
    /* the dispersion line itself leads the words (wordsOf), never repeated here */
    if (x.T === 'poissonrate') out.push(adj(x) ? tr('Events are taken to happen independently within each {one}.', u) : x.n >= 2 ? tr('Events are taken to happen independently; events that cluster make the 95% CI too narrow.')
      : tr('The 95% CI is for this one {one}’s rate; it assumes events happen independently at one steady rate.', u));
    if (x.T === 'reri') {
      const c00 = x.cells.find(q => q.a === 0 && q.b === 0), share = c00 && c00.n > 0 ? c00.yes / c00.n : NaN;
      /* the odds scale: a stronger caution when the outcome is common in the "neither" group (ruling of 10 Dec 2026, point 19; Knol and VanderWeele 2012) */
      if (fin(share) && share > 0.1) out.push(tr('The outcome is not rare: {s}% of those with neither exposure had it, so odds ratios overstate risk ratios and RERI here is on the odds scale only.', { s: sig(share * 100, 3) }));
      else if ((x.pr.warnings || []).includes('odds_ratios_used')) out.push(tr('Odds ratios stand in for risk ratios, which holds only when the outcome is rare.'));
      /* the delta-method intervals in small samples (point 18; Zou 2008, cited in the details' Method row only) */
      out.push(tr('The 95% CIs of RERI and the attributable proportion are by the delta method, which can be too narrow in small samples.'));
      /* the MOVER interval of RERI (Zou 2008), which holds up better there (G13-E1, C) */
      const mv = x.pr.reriMover; if (mv && hasCi(mv.interval)) out.push(tr('By the MOVER method, which is better in small samples, the 95% CI of RERI is {lo} to {hi}.', { lo: sig(mv.interval[0], 3), hi: sig(mv.interval[1], 3) }));
      /* events per parameter (Peduzzi and colleagues 1996): the rarer outcome over the exposures, their product and the covariates */
      const yes = x.cells.reduce((s, q) => s + (fin(q.yes) ? q.yes : 0), 0), all = x.cells.reduce((s, q) => s + (fin(q.n) ? q.n : 0), 0), k = 3 + x.cov.length, epv = Math.min(yes, all - yes) / k;
      if (all > 0 && epv < 10) out.push(tr('There are {e} events for each of the {k} terms of the model, below the 10 often asked for, so the odds ratios may be biased.', { e: sig(epv, 2), k }));
      if (x.pr.rr10 < 1 || x.pr.rr01 < 1) out.push(tr('An exposure alone lowered the odds; RERI is easiest to read with each exposure coded so that “no” has the lower risk (Knol and colleagues, 2011).'));
      if (!x.pr.synergy && x.pr.synergyReason) out.push(tr('The synergy index cannot be worked out here: the two exposures alone add nothing to the odds between them.'));
    }
    return out;
  }
  function wordsOf(x, tr, pOf) {
    const pr = x.pr;
    if (x.T === 'poissonrate') {
      /* with 2 or more units the dispersion test comes first and the exact interval is labelled as assuming one shared rate (ruling of 10 Dec 2026, point 6) */
      const v = Object.assign({ e: pr.events, t: sig(pr.time), au: x.au ? NB + x.au : '', r: sig(pr.rate.estimate), per: perWords(x, tr), ci: ci(rateCi(x), tr) }, oneMany(x, tr)), dl = dispLine(x, tr, pOf || (p => R.P.text(p)));
      const one = pr.events === 1;
      return (dl ? [dl] : []).concat([adj(x) ? (one ? tr('In total, {e} event was recorded in {t}{au} of observation, a rate of {r} {per} ({ci}, allowing for the {many} differing).', v) : tr('In total, {e} events were recorded in {t}{au} of observation, a rate of {r} {per} ({ci}, allowing for the {many} differing).', v))
        : x.n >= 2 ? (one ? tr('In total, {e} event was recorded in {t}{au} of observation, a rate of {r} {per} ({ci}, if the {many} share one rate).', v) : tr('In total, {e} events were recorded in {t}{au} of observation, a rate of {r} {per} ({ci}, if the {many} share one rate).', v))
        : (one ? tr('In total, {e} event was recorded in {t}{au} of observation, a rate of {r} {per} ({ci}).', v) : tr('In total, {e} events were recorded in {t}{au} of observation, a rate of {r} {per} ({ci}).', v))]);
    }
    const e = pr.reri, v = { a: x.ex[0] || '', b: x.ex[1] || '', r: sig(e.estimate, 3), ci: ci(e.interval, tr, q => sig(q, 3)), o11: sig(pr.rr11, 3), o10: sig(pr.rr10, 3), o01: sig(pr.rr01, 3), adj: joinNames(x.cov, tr) };
    const first = tr('Compared with neither exposure, the odds ratio was {o11} with both {a} and {b}, {o10} with {a} alone and {o01} with {b} alone.', v);
    /* on the additive scale (Knol and VanderWeele 2012): the 95% CI of RERI above 0, below 0, or across it */
    const lead = hasCi(e.interval) && e.interval[0] > 0 ? tr('The exposures showed a positive interaction on the additive scale') : hasCi(e.interval) && e.interval[1] < 0 ? tr('The exposures showed a negative interaction on the additive scale')
      : tr('There was no significant interaction between the exposures on the additive scale');
    return [first, lead + ' ' + tr('(RERI = {r}, {ci}', v) + (x.cov.length ? '; ' + tr('adjusted for {adj}', v) : '') + ').'];
  }
  /* RERI: the four groups by exposure, n and how many with the outcome (the hand-over's counts), and the odds ratio of each against neither */
  function cellTable(x, tr) {
    const pr = x.pr, or = { '00': 1, '10': pr.rr10, '01': pr.rr01, '11': pr.rr11 }, nm = (a, b) => (a && b ? tr('Both') : a ? tr('{a} only', { a: x.ex[0] }) : b ? tr('{b} only', { b: x.ex[1] }) : tr('Neither'));
    const rows = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => { const c = x.cells.find(q => q.a === a && q.b === b) || {}; return [nm(a, b), fin(c.n) ? String(c.n) : '', fin(c.yes) ? String(c.yes) : '', a || b ? sig(or[String(a) + b], 3) : tr('1 (reference)')]; });
    return { head: [tr('Exposure'), tr('n'), tr('Yes'), tr('Odds ratio')], rows };
  }
  /* an interval as "lo to hi", for a cell under a "95% CI" heading */
  const span = (c, tr, f = sig) => (hasCi(c) ? tr('{lo} to {hi}', { lo: f(c[0]), hi: f(c[1]) }) : '');
  /* the rate's table: one row, a heading per number, units in the headings (fix round 1 of the UI review: never "40, 95% CI ..." in one cell) */
  function rateTable(x, tr) {
    const pr = x.pr, per = perWords(x, tr);
    return { head: [tr('Events'), tr('Amount observed') + (x.au ? ' (' + x.au + ')' : ''), tr('Rate ({per})', { per }), tr('95% CI ({per})', { per })],
      rows: [[String(pr.count.estimate), sig(pr.time), sig(pr.rate.estimate), span(rateCi(x), tr)]] };
  }
  /* every estimate and interval: [label, text], each number its own row */
  function estRows(x, tr) {
    const pr = x.pr;
    if (x.T === 'poissonrate') {
      const per = perWords(x, tr), shared = x.n >= 2 ? ', ' + tr('{many} sharing one rate', oneMany(x, tr)) : '';
      const a = adj(x), nb = a && pr.negativeBinomial && Array.isArray(pr.negativeBinomial.rate.ci) && pr.negativeBinomial.rate.ci.every(fin) ? pr.negativeBinomial.rate.ci : null;
      return [[tr('Events'), String(pr.count.estimate)], [a ? tr('Events, 95% CI, if the {many} share one rate', oneMany(x, tr)) : tr('Events, 95% CI'), span(pr.count.ci, tr)], [tr('Amount observed') + (x.au ? ' (' + x.au + ')' : ''), sig(pr.time)],
        a ? [tr('Rate ({per})', { per }), sig(pr.rate.estimate)] : [tr('Rate ({per}){shared}', { per, shared }), sig(pr.rate.estimate)],
        a ? [tr('Rate, 95% CI ({per}), quasi-Poisson', { per }), span(rateCi(x), tr)] : [tr('Rate, 95% CI ({per}){shared}', { per, shared }), span(pr.rate.ci, tr)]]
        .concat(nb ? [[tr('Rate, 95% CI ({per}), negative binomial', { per }), span(nb, tr)]] : []);
    }
    const s3 = q => sig(q, 3), row = (k, e) => [k, s3(e.estimate) + (hasCi(e.interval) ? ', ' + ci(e.interval, tr, s3) : '')];
    return [row(tr('RERI'), pr.reri), row(tr('Attributable proportion'), pr.ap)].concat(pr.synergy ? [row(tr('Synergy index'), pr.synergy)] : [])
      .concat([row(tr('Ratio of odds ratios (multiplicative)'), pr.multiplicative)]);
  }
  const tableEl = (el, t) => el('table', { class: 'rtab cp' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', BLUE = '#0072B2', GREY = '#6b7785';
  /* a rate: each unit's own count over its amount (open circles, 2 units or more: one unit is the square itself), the overall rate with its 95% CI
     (a filled square and a bar); the tick labels kept clear of the turned axis title (fix round 1) */
  function rateChart(x, tr) {
    const u = oneMany(x, tr), vs = x.n >= 2 ? ((x.groups[0] || {}).values || []).filter(fin) : [], c = rateCi(x), est = x.pr.rate.estimate;
    const hi0 = Math.max(est, ...(hasCi(c) ? [c[1]] : []), ...vs), top = hi0 > 0 ? hi0 * 1.08 : 1, W = 330, H = 300, Y0 = 20, Y1 = 250, X0 = 96, XA = vs.length ? 270 : 190;
    const Y = v => Y1 - v / top * (Y1 - Y0), T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    let s = '<line x1="' + X0 + '" x2="' + X0 + '" y1="' + Y0 + '" y2="' + Y1 + '" stroke="' + INK + '"/>';
    for (let k = 0; k <= 4; k++) { const v = top * k / 4; s += '<line x1="' + (X0 - 5) + '" x2="' + X0 + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + INK + '"/>' + T(X0 - 8, Y(v) + 4, sig(v, 3), ' text-anchor="end"'); }
    vs.forEach((v, i) => { const px = 120 + ((i * 37) % 50); s += '<circle cx="' + px + '" cy="' + Y(v).toFixed(1) + '" r="4" fill="none" stroke="' + GREY + '" stroke-width="1.4"/>'; });
    if (hasCi(c)) s += '<line x1="' + XA + '" x2="' + XA + '" y1="' + Y(c[0]).toFixed(1) + '" y2="' + Y(c[1]).toFixed(1) + '" stroke="' + INK + '" stroke-width="2"/>' + ['0', '1'].map(i => '<line x1="' + (XA - 8) + '" x2="' + (XA + 8) + '" y1="' + Y(c[i]).toFixed(1) + '" y2="' + Y(c[i]).toFixed(1) + '" stroke="' + INK + '" stroke-width="2"/>').join('');
    s += '<rect x="' + (XA - 6) + '" y="' + (Y(est) - 6).toFixed(1) + '" width="12" height="12" fill="' + BLUE + '" stroke="' + INK + '"/>';
    s += vs.length ? T(145, H - 30, cut(tr('Each {one}', u), 16), ' text-anchor="middle"') + T(XA, H - 30, cut(tr('All {many}', u), 16), ' text-anchor="middle"') : T(XA, H - 30, cut(tr('The {one}', u), 22), ' text-anchor="middle"');
    s += '<text transform="translate(16 ' + ((Y0 + Y1) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="13" fill="' + INK + '">' + esc(cut(tr('Rate') + ' (' + perWords(x, tr) + ')', 40)) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Rate of {m}', { m: x.m })) + '">' + s + '</svg>';
  }
  /* RERI: the odds ratio of each exposure group against neither on a log scale, with the sum the two alone would give (an open diamond) */
  function reriChart(x, tr) {
    const pr = x.pr, add = pr.rr10 + pr.rr01 - 1, items = [[tr('{a} only', { a: x.ex[0] || '' }), pr.rr10], [tr('{b} only', { b: x.ex[1] || '' }), pr.rr01], [tr('Both'), pr.rr11]];
    const vals = items.map(i => i[1]).concat(add > 0 ? [add] : [], [1]).filter(v => fin(v) && v > 0), lo = Math.log(Math.min(...vals) / 1.3), hi = Math.log(Math.max(...vals) * 1.3);
    const W = 420, H = 230, X0 = 130, X1 = W - 20, X = v => X0 + (Math.log(v) - lo) / (hi - lo) * (X1 - X0);
    const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    let s = '<line x1="' + X(1).toFixed(1) + '" x2="' + X(1).toFixed(1) + '" y1="20" y2="170" stroke="' + INK + '" stroke-dasharray="4 3"/>';
    items.forEach(([nm, v], i) => { const y = 45 + i * 45; s += T(X0 - 8, y + 4, cut(nm, 18), ' text-anchor="end"');
      if (fin(v) && v > 0) s += '<line x1="' + X(1).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + y + '" y2="' + y + '" stroke="' + BLUE + '" stroke-width="10"/>';
      if (i === 2 && add > 0) s += '<path d="M' + X(add).toFixed(1) + ' ' + (y - 9) + ' l9 9 l-9 9 l-9 -9 z" fill="#fff" stroke="' + INK + '" stroke-width="1.6"/>'; });
    s += '<line x1="' + X0 + '" x2="' + X1 + '" y1="180" y2="180" stroke="' + INK + '"/>';
    const ticks = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].filter(v => Math.log(v) >= lo && Math.log(v) <= hi);
    for (const v of ticks) s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="180" y2="185" stroke="' + INK + '"/>' + T(X(v), 199, String(v), ' text-anchor="middle"');
    s += T((X0 + X1) / 2, H - 6, tr('Odds ratio against neither (log scale)'), ' text-anchor="middle"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Odds ratios of {a}, {b} and both', { a: x.ex[0] || '', b: x.ex[1] || '' })) + '">' + s + '</svg>';
  }
  const capOf = (x, tr) => (x.T === 'poissonrate'
    ? (x.n >= 2 ? tr('{m} {per} (n = {n} {many}). Open circles: the rate of each {one}; square and bar: the rate of all {many} together, with its 95% CI.', Object.assign({ m: R.cap1(x.m), per: perWords(x, tr), n: x.n }, oneMany(x, tr)))
      : tr('{m} {per} (n = 1 {one}). Square and bar: the rate with its 95% CI.', Object.assign({ m: R.cap1(x.m), per: perWords(x, tr) }, oneMany(x, tr))))
    : tr('Odds ratio of each exposure group against neither (n = {n}). Open diamond: the odds ratio with both that the two alone would add up to.', { n: x.n }));
  function figureOf(x, tr) { return { svg: x.T === 'poissonrate' ? rateChart(x, tr) : reriChart(x, tr), caption: capOf(x, tr) }; }
  function figure(x, kit) {
    const { el, tr } = kit, r = figureOf(x, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = cautions(x, tr);
    const table = x.T === 'poissonrate' ? tableEl(el, rateTable(x, tr)) : tableEl(el, cellTable(x, tr));
    return { words: wordsOf(x, tr), table: el('div', {}, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function how(x, tr) {
    if (adj(x)) return tr('Exact Poisson 95% CI of the count (Garwood 1936); the rate’s 95% CI allows for the differences between {many}: quasi-Poisson, the standard error scaled by the dispersion {phi}, t on {df} df (McCullagh and Nelder 1989), with a negative binomial interval beside it where it could be fitted (Cameron and Trivedi 1998); Pearson’s dispersion test on the unit totals, k − 1 df (Cochran 1954)',
      Object.assign({ phi: sig(adj(x).dispersion, 3), df: adj(x).df }, oneMany(x, tr)));
    if (x.T === 'poissonrate') return x.n >= 2 ? tr('Exact Poisson 95% CI of the count (Garwood 1936), the rate its limits over the amount observed, assuming the units share one rate; Pearson’s dispersion test on the unit totals, k − 1 df (Cochran 1954)')
      : tr('Exact Poisson 95% CI of the count (Garwood 1936), the rate its limits over the amount observed');
    return tr('Logistic regression of the outcome on both exposures and their product{adj}; RERI, the attributable proportion and the synergy index from the odds ratios, 95% CIs by the delta method (Hosmer and Lemeshow 1992), which can be too narrow in small samples (Zou 2008), the synergy index on the log scale',
      { adj: x.cov.length ? tr(', adjusted for {c}', { c: joinNames(x.cov, tr) }) : '' });
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p, kit), dl = x.T === 'poissonrate' ? dispLine(x, tr, v => R.P.text(v)) : '', ck = (dl ? [dl] : []).concat(cautions(x, tr));
    const rows = [[tr('Method'), how(x, tr)]].concat(x.T === 'reri' ? [[tr('Exposures'), joinNames(x.ex, tr)], [tr('Covariates'), x.cov.length ? joinNames(x.cov, tr) : tr('None')]] : [[tr('Amount observed'), x.amount]]);
    const data = x.T === 'reri' ? [el('h3', { text: tr('Groups by exposure') }), tableEl(el, cellTable(x, tr))] : [];
    return { data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(estRows(x, tr))].concat(ck.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []),
      analysed: trn(x.n, '1 {one}', '{n} {many}', oneMany(x, tr)), entered: fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m);
    return Object.assign(facts({ measure: m.name }, r.primary.result, r.primary.test, r.unit || {}, (r.input && r.input.groups) || []), { mm: m, s: { one: c.one, many: c.many } });
  }
  /* a column name in a sentence: "was" or "were" as it reads ("Events were counted", "Disease was"; fix round 1) */
  const verbOf = (name, tr) => (/[^su]s$/i.test(bare(name)) ? tr('were') : tr('was'));
  const reportDoc = {
    /* the Result page's noun (plan.js subj: subjects when the plan names none), never the report's plain "units" (fix round 1; as families/equivalence.js) */
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    /* the Methods sentence with the column's own agreement (report-writer.js testLine): "Events were analysed ..." */
    methodSentence(c, kit, version) {
      const x = ofReport(c, kit), v = { m: R.cap1(bare(x.mm.name)), was: verbOf(x.mm.name, kit.tr), t: version };
      return x.T === 'poissonrate' ? (version ? kit.tr('{m} {was} analysed as a rate of events with its exact Poisson 95% CI in Tally {t}.', v) : kit.tr('{m} {was} analysed as a rate of events with its exact Poisson 95% CI in Tally.', v))
        : (version ? kit.tr('{m} {was} analysed for interaction on the additive scale (RERI) in Tally {t}.', v) : kit.tr('{m} {was} analysed for interaction on the additive scale (RERI) in Tally.', v));
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = x.T === 'reri' ? cellTable(x, tr) : rateTable(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [kit.bound(wordsOf(x, tr, v => kit.fmtP(v)).concat(cautions(x, tr)).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit);
      const u = oneMany(x, kit.tr), many = x.n === 1 ? u.one : u.many;
      const m = R.cap1(bare(x.mm.name)), was = verbOf(x.mm.name, kit.tr);
      return x.T === 'poissonrate' ? kit.rich('{m} {was} counted on {n} {many}, each over its own amount observed ({a}).', { m, was, n: x.n, many, a: R.lowName(x.amount) })
        : kit.rich('{m} (yes or no) {was} recorded on {n} {many}, each with or without {a} and {b}.', { m, was, n: x.n, many, a: x.ex[0] || '', b: x.ex[1] || '' });
    },
    usedSentence(c, kit) { const x = ofReport(c, kit), u = oneMany(x, kit.tr); return kit.tr('All {n} {many} with every value were used.', { n: x.n, many: x.n === 1 ? u.one : u.many }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      const u = oneMany(x, tr);
      return [row(tr('Independence'), x.T === 'reri' ? tr('Each row one {one}; rows that shared a {one} were refused', u) : tr('The rows of one {one} were added up first: its events and its amount', u))]
        .concat(cautions(x, tr).map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { const x = ofReport(c, kit); return estRows(x, kit.tr).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const pu = inp.plan && inp.plan.unit, x = Object.assign(facts({ measure: m.name }, pr, r.primary.test, r.unit || {}, (r.input && r.input.groups) || []), { s: pu && pu.one ? pu : { one: tr('subject'), many: tr('subjects') } }), fg = figureOf(x, tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(fg.svg);
      const w = Math.min(pageW, x.T === 'poissonrate' ? 80 : 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: fg.svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'countpicks', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true });
})(typeof window !== 'undefined' ? window : globalThis);

// The difference of two paired shares (job stats-g13-s1, 10 Dec 2026; row 13.13 of docs/STATS-PROGRESS.md): the same units answered yes or no under
// two conditions, and the share answering yes under the second minus the share under the first, with its 95% CI. The engine's
// paired_proportion_difference (engine/results/pairedprop.mjs) on the 2 x 2 table of each unit's two answers: the difference (b - c) / n with
// Newcombe's hybrid score interval (1998, method 10) as the interval reported, and Tango's score interval (1998) and the Bonett-Price adjusted Wald
// interval (2012) beside it (Fagerland, Lydersen and Laake 2014: all three keep close to 95%; the plain Wald interval does not and is not offered).
// The hand-over reads the two answers as McNemar's test does (handover.js PAIRED and YN_DOORS: one answer per unit under each condition, 1 for yes and
// 0 for no; a unit without both is left out and counted; a holder's answers are never summarised). This file only counts the four cells of the table
// from those lists, each unit once, so the engine is given units, never rows. Chosen from the list only (listOnly). Numbers come only from the engine.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const ID = 'paired_proportion_difference';
  const TESTS = { [ID]: { input: { kind: 'paired' }, extra: [], report: true } };
  const NAMES = { [ID]: 'Difference of two paired shares' };
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  /* the engine's refusals, under codes the adapter words (engine-adapter.js REASON_WORDS) */
  const REASONS = { no_pairs: 'pp_no_pairs', counts_must_be_whole_numbers: 'pp_not_yes_no', bad_level: 'pp_bad_level' };

  /* ---------------- the engine ---------------- */
  /* the four cells from the hand-over's two lists (place i the same unit in both): a = yes both times, b = yes under the second only, c = yes under the
     first only, d = no both times (the engine's convention: difference = second minus first) */
  function tableOf(input) {
    const f = input[0].values, s = input[1].values, t = { bothYes: 0, yesOnlySecond: 0, yesOnlyFirst: 0, bothNo: 0 };
    for (let i = 0; i < f.length; i++) { if (f[i] === 1 && s[i] === 1) t.bothYes++; else if (s[i] === 1) t.yesOnlySecond++; else if (f[i] === 1) t.yesOnlyFirst++; else t.bothNo++; }
    return t;
  }
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, ID, tableOf(input), { level: 0.95 }), { test: id }), q = primary.result;
    if (q && q.ok === false && REASONS[q.reason]) primary.result = Object.assign({}, q, { reason: REASONS[q.reason], engineReason: q.reason });
    return { primary, robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_an_interval' }, means: [] };
  }
  const fits = (id, input) => {
    if (!Array.isArray(input)) return 'test_not_in_adapter';
    if (input.length < 2) return 'fewer_than_2_groups';
    if (input.length !== 2) return 'test_does_not_fit_the_groups';
    if (!input.every(g => g && Array.isArray(g.values))) return 'group_without_answers';
    if (input[0].values.length !== input[1].values.length) return 'unequal_lengths';
    return input.every(g => g.values.every(v => v === 0 || v === 1)) ? null : 'values_not_yes_or_no';
  };
  const plans = (c, g) => { const k = c.k || g.length;
    return k === 2 && g.length === 2 && !c.summary && !c.slope && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && !c.log; };
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => tr('Difference of the two shares answering yes, with its 95% CI (Newcombe)');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('No test: an estimate with its 95% CI'), comparisons: tr('No comparison') });
  const perUnit = () => 2;
  /* the engine's own record: the difference at 95%, Newcombe's interval by rule */
  const plannedAs = (an, pr) => !!pr && pr.ok === true && pr.analysis === ID && Math.abs(pr.level - 0.95) < 1e-9 && !!pr.effect && pr.effect.method === 'newcombe';

  /* the page before the run (as families/counts.js for McNemar's test: the groups' own page reads yes and no as not numbers) */
  const YN = /^(yes|no|1|0|true|false)$/i;
  function screen(d, an, { tr, trn, PL }) {
    if (!an || an.id !== ID) return null;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), k = d.order.length, keys = live.map(r => r.id + '\u0001' + r.group), counts = d.order.map(g => new Set(live.filter(r => r.group === g).map(r => r.id)).size);
    return { card: nameOf(ID, tr), title: nameOf(ID, tr),
      heads: [tr('Columns'), tr('Conditions'), tr('{u} per condition', { u: s.many.charAt(0).toUpperCase() + s.many.slice(1) }), tr('Values'), tr('Left out or died')],
      cells: [d.wide ? d.order.join(', ') : `${d.groupCol}, ${d.measureCol}`, d.order.join(', '), counts.join(', '), tr('Answers'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[new Set(keys).size === keys.length, tr('One answer per {one} under each condition', { one: s.one })], [k === 2, tr('Two conditions')],
        [live.length > 0 && live.every(r => YN.test(r.value.trim())), tr('Answers yes or no')]] };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) { const Rs = p.result, D = Rs.data; return facts(Rs.primary.result, D.order || [], kit.PL().subj(p.plan.answers)); }
  function facts(pr, order, s) { return { pr, t: pr.table, n: pr.n, a: order[0] || '', b: order[1] || '', s, iv: pr.intervals || {}, still: Array.isArray(pr.warnings) && pr.warnings.includes('no_pair_changed') }; }
  /* percentage points, one decimal, a true minus */
  const pp = (f, v) => f(v * 100, 1);
  const ivTxt = (x, tr, f, c) => (hasCi(c) ? tr('95% CI {lo} to {hi}', { lo: pp(f, c[0]), hi: pp(f, c[1]) }) : '');
  function sentence(x, tr, f) {
    const v = { a: x.a, b: x.b, n: x.n, many: x.s.many, s1: pp(f, x.pr.shares.first), s2: pp(f, x.pr.shares.second), d: pp(f, x.pr.difference), ci: ivTxt(x, tr, f, x.pr.effect.ci) };
    /* "a change of ... from A to B", never "B minus A": the registry's note on "B minus A" speaks of means (fix round 1 of the UI review) */
    const out = [tr('Of {n} {many}, {s1}% answered yes under {a} and {s2}% under {b}, a change of {d} percentage points from {a} to {b} ({ci}, Newcombe’s method).', v)];
    if (x.still) out.push(tr('No {one} changed answer between the two, so the difference is 0 and its interval rests on the number of {many} alone.', { one: x.s.one, many: x.s.many }));
    return out;
  }
  /* the table of the two answers of each unit: the first condition in rows, the second in columns */
  const tableData = (x, tr) => ({ head: [tr('{a} (rows), {b} (columns)', { a: x.a, b: x.b }), tr('Yes'), tr('No')],
    rows: [[tr('Yes'), String(x.t.bothYes), String(x.t.yesOnlyFirst)], [tr('No'), String(x.t.yesOnlySecond), String(x.t.bothNo)]] });
  /* the three intervals: [label, text], the one reported first */
  function intervalRows(x, tr, f) {
    const one = (k, name) => (x.iv[k] && hasCi(x.iv[k].ci) ? [name, pp(f, x.iv[k].ci[0]) + ' ' + tr('to') + ' ' + pp(f, x.iv[k].ci[1])] : null);
    return [one('newcombe', tr('Newcombe hybrid score, reported (percentage points)')), one('tango', tr('Tango score (percentage points)')), one('bonett_price', tr('Bonett-Price adjusted Wald (percentage points)'))].filter(Boolean);
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: the difference with its three 95% CIs, each with its own marker and label ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2';
  /* ticks at round steps (1, 2, 2.5 or 5 times a power of 10), so 0, always inside the axis, has its own tick (fix round 1) */
  const stepOf = (a, b) => { const raw = (b - a) / 4, m = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(k => k * m).find(k => k >= raw - 1e-15); };
  const placesOf = st => { let d = 0; while (d < 3 && Math.abs(Math.round(st * 10 ** d) - st * 10 ** d) > 1e-9) d++; return d; };
  function ticksOf(a, b) { const st = stepOf(a, b), out = []; for (let k = Math.ceil(a / st - 1e-9); k * st <= b + 1e-12; k++) out.push(k * st); return out; }
  function chart(x, tr) {
    const rows = [['newcombe', 'Newcombe', 'circle'], ['tango', 'Tango', 'square'], ['bonett_price', 'Bonett-Price', 'diamond']].filter(r => x.iv[r[0]] && hasCi(x.iv[r[0]].ci));
    const W = 420, H = 70 + rows.length * 40, X0 = 120, X1 = W - 20, lo = Math.min(0, ...rows.map(r => x.iv[r[0]].ci[0])), hi = Math.max(0, ...rows.map(r => x.iv[r[0]].ci[1]));
    const pad = (hi - lo) * 0.08 || 0.05, a = lo - pad, b = hi + pad, X = v => X0 + (v - a) / (b - a) * (X1 - X0), dp = placesOf(stepOf(a, b) * 100), num = v => (Math.abs(v) < 1e-12 ? '0' : (v * 100).toFixed(dp).replace('-', '−'));
    const T = (px, py, t, o) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="13" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    let s = '<line x1="' + X(0).toFixed(1) + '" x2="' + X(0).toFixed(1) + '" y1="20" y2="' + (H - 40) + '" stroke="' + INK + '" stroke-dasharray="4 3"/>';
    rows.forEach((r, i) => {
      const y = 40 + i * 40, c = x.iv[r[0]].ci, m = r[0] === 'bonett_price' ? x.iv[r[0]].centre : x.pr.difference, px = X(m);
      s += T(X0 - 8, y + 4, r[1], ' text-anchor="end"') + '<line x1="' + X(c[0]).toFixed(1) + '" x2="' + X(c[1]).toFixed(1) + '" y1="' + y + '" y2="' + y + '" stroke="' + INK + '" stroke-width="1.6"/>';
      s += r[2] === 'circle' ? '<circle cx="' + px.toFixed(1) + '" cy="' + y + '" r="5" fill="' + BLUE + '" stroke="' + INK + '"/>'
        : r[2] === 'square' ? '<rect x="' + (px - 5).toFixed(1) + '" y="' + (y - 5) + '" width="10" height="10" fill="#fff" stroke="' + INK + '" stroke-width="1.4"/>'
          : '<path d="M' + px.toFixed(1) + ' ' + (y - 6) + ' l6 6 l-6 6 l-6 -6 z" fill="#fff" stroke="' + INK + '" stroke-width="1.4"/>';
    });
    const ay = H - 40; s += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + ay + '" y2="' + ay + '" stroke="' + INK + '"/>';
    for (const v of ticksOf(a, b)) { s += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + ay + '" y2="' + (ay + 5) + '" stroke="' + INK + '"/>' + T(X(v), ay + 19, num(v), ' text-anchor="middle"'); }
    s += T((X0 + X1) / 2, H - 4, tr('{b} − {a} (percentage points)', { a: x.a, b: x.b }), ' text-anchor="middle"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Change in the share answering yes from {a} to {b}, with three 95% CIs', { a: x.a, b: x.b })) + '">' + s + '</svg>';
  }
  const capOf = (x, tr) => tr('Change in the share answering yes from {a} to {b}, with its 95% CI by three methods (n = {n} {many}). Newcombe’s is the one reported.', { a: x.a, b: x.b, n: x.n, many: x.s.many });
  function figure(x, kit) {
    const { el, tr } = kit;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const minus = kit => (v, d) => kit.f(v, d).replace('-', '−');
  function view(p, kit) {
    const { el, tr } = kit, f = minus(kit), x = read(p, kit);
    /* no P here (an interval screen): a plain pointer to McNemar's test, chosen from the list (ruling of 10 Dec 2026, optional point; fix round 1) */
    return { words: sentence(x, tr, f).concat([tr('For a P value, choose McNemar’s test.')]), table: tableEl(el, tableData(x, tr)), figure: figure(x, kit) };
  }
  function details(p, kit) {
    const { el, tr, kv } = kit, f = minus(kit), x = read(p, kit);
    const rows = [[tr('Method'), tr('Change in the share answering yes from {a} to {b}: ({c2} − {c1}) / n, from the {many} whose answer changed', { a: x.a, b: x.b, c1: x.t.yesOnlyFirst, c2: x.t.yesOnlySecond, many: x.s.many })],
      [tr('Pairs'), String(x.n)]];
    return { data: [], test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('95% CI') }), kv(intervalRows(x, tr, f))] };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), g = r.input.groups || [];
    return Object.assign(facts(r.primary.result, g.map(q => q.name), { one: c.one, many: c.many }), { m });
  }
  const fix = kit => (v, d) => kit.fixed(v, d).replace('-', '−');
  const reportDoc = {
    /* the Result page's noun (plan.js subj: subjects when the plan names none), never the report's plain "units" (fix round 1; as families/equivalence.js) */
    unitWords(c, kit) { const u = c && c.plan && c.plan.unit; return u && u.one ? {} : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), f = fix(kit), t = tableData(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [sentence(x, tr, f).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit);
      return kit.rich('{n} {many} each answered yes or no under {a} and under {b}.', { n: x.n, many: x.n === 1 ? c.one : c.many, a: x.a, b: x.b });
    },
    /* the Methods sentence: what was compared, never "Measurement was analysed" (report-writer.js testLine; fix round 1) */
    methodSentence(c, kit, version) {
      const v = { one: c.one, t: version };
      return version ? kit.tr('The two answers of each {one} were compared as a difference of two paired shares in Tally {t}.', v) : kit.tr('The two answers of each {one} were compared as a difference of two paired shares in Tally.', v);
    },
    usedSentence(c, kit) { return kit.tr('All {n} {many} with both answers were used.', { n: ofReport(c, kit).n, many: c.many }); },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, { tr }) { return tr('Change in a paired share from the first condition to the second, with Newcombe’s hybrid score 95% CI (1998, method 10); Tango’s score interval and the Bonett-Price adjusted Wald interval given beside it'); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Pairing'), tr('Each {one} answered under both conditions; each counts once', { one: c.one })),
        row(tr('Answers that changed'), x.still ? tr('None: the difference is 0 and its interval rests on the number of {many} alone', { many: c.many }) : tr('{k} of {n}', { k: x.t.yesOnlyFirst + x.t.yesOnlySecond, n: x.n }))];
    },
    effectRows(c, kit) { const x = ofReport(c, kit), f = fix(kit); return intervalRows(x, kit.tr, f).map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !r.input) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const svg = chart(facts(pr, (r.input.groups || []).map(q => q.name), { one: '', many: '' }), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 110), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'pairedshare', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, plannedAs, perUnit, screen, reportDoc, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);

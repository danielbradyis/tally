// Both sexes inside every holder, the thing given to whole holders (job dead-ends, crossover builder, 5 Dec 2026):
// `splitsex`, the split-plot design reduced to one value per holder (engine/results/groups.mjs splitsex). The main result:
// each holder's value is the plain mean of its two sex means, compared between the sides by Welch's t test, with Hedges' g.
// Beside it, fixed in advance and never a gate: the female-minus-male difference in each holder, compared between the sides
// by Welch's t test (Matthews and others 1990; Mead, Gilmour and Mead 2012). Holders with one sex only are left out and
// counted. The hand-over (handover.js) gives { sides, rows: [{ side, holder, sex, value }] }; the holder values the figure
// shows are the engine's own means (unitRows) of each holder and sex, averaged as the engine averages them. Each holder is
// read under both sexes, so the input kind is 'repeated' and the report goes through reportDoc (report-page.js counts each
// holder once). The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const NB = ' ';
  const TESTS = { splitsex: { input: { kind: 'repeated' }, extra: [], report: true } };
  const NAMES = { splitsex: "Welch's t test on the holder values, with the sex difference in each holder" };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const plural = h => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(h) : h + 's');

  /* the chooser names the test with the pack's own holder word ("One value per class (the sexes averaged), then ..."): every holder word passes */
  const CHOSEN = /^One value per (.+) \(the sexes averaged\), then Welch's t test; and the female-minus-male difference in each \1 compared between the sides \(Welch's t test\)$/;
  class Names extends Array { includes(n) { return super.includes(n) || CHOSEN.test(String(n)); } }
  const named = id => (id === 'splitsex' ? new Names() : []);

  /* ---------------- the datasheet: the side, the holder, the sex and the value of each row ---------------- */
  function gather({ t, X, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark the column of what was given, the holder, the sex and a measurement column in the datasheet.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0 || w.holder < 0) return need;
    const jg = w.group, jy = w.measure, jh = w.holder, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(jy, r);
      if (!g && !v) continue;
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: v, holder: cell(jh, r), mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jy].name,
      decimals: X.decimals(t, jy), others: [], holder: colName(t.cols[jh].name) };
  }
  function screen(d, an, { tr, trn, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const numeric = live.every(r => /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(r.value)), H = side => new Set(live.filter(r => r.group === side).map(r => r.holder)).size;
    return { card: tr('Compare groups'), title: tr('Compare groups'), heads: [tr('Columns'), tr('Groups'), tr('{h} per group', { h: cap(d.holder || tr('Holders')) }), tr('Values'), tr('Left out or died')],
      cells: [`${d.groupCol}, ${d.measureCol}`, d.order.join(', '), list(d.order.map(g => String(H(g)))), tr('Numbers'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[true, tr('One value per {h}: the mean of its two sex means', { h: (d.holder || tr('holder')).toLowerCase() })], [d.order.length === 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })], [numeric, tr('Numeric values')]] };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => (!isRec(input) || !Array.isArray(input.sides) || !Array.isArray(input.rows) ? 'test_not_in_adapter' : input.sides.length !== 2 ? 'test_does_not_fit_the_groups' : null);
  /* the planned test; then each holder's value under each sex, the engine's own means (unitRows), for the figure and the table */
  async function runs(A, id, inp, options, unit, call) {
    const primary = await call(A, id, inp, options);
    const pr = primary && primary.result;
    if (pr && pr.ok && typeof A.unitRows === 'function' && Array.isArray(pr.sexLevels)) {
      const key = q => JSON.stringify([q.side, q.holder, q.sex]), m = A.unitRows(inp.rows.map(key), 'average', [{ values: inp.rows.map(q => q.value), how: 'mean' }]);
      if (m && !m.reason && Array.isArray(m.labels)) {
        const at = new Map(m.labels.map((k, i) => [k, m.cols[0][i]])), hv = [];
        for (const side of inp.sides) for (const h of [...new Set(inp.rows.filter(q => q.side === side).map(q => q.holder))]) {
          const both = pr.sexLevels.map(s => at.get(JSON.stringify([side, h, s])));
          if (both.every(fin)) hv.push({ side, holder: String(h), value: (both[0] + both[1]) / 2, diff: both[0] - both[1] });
        }
        Object.defineProperty(inp, 'holderValues', { value: hv, enumerable: false });   /* read by input(b), not passed on */
      }
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  function input(b) {
    const x = b.input, hv = Array.isArray(x.holderValues) ? x.holderValues : [];
    const groups = x.sides.map(s => { const mine = hv.filter(q => q.side === s); return { name: s, values: mine.map(q => q.value), holders: mine.map(q => q.holder), diffs: mine.map(q => q.diff) }; });
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* each holder holds several rows (both sexes): the report counts each holder once (report-page.js within) */
  const perUnit = (id, x) => { if (!isRec(x) || !Array.isArray(x.rows)) return 1; const n = new Map(); for (const q of x.rows) { const k = q.side + '\u0001' + q.holder; n.set(k, (n.get(k) || 0) + 1); } return Math.max(1, ...n.values()); };
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.main && pr.main.ok && pr.main.test && pr.main.test.alpha === an.alpha && pr.main.test.sided === 'two');

  /* ---------------- the plan ---------------- */
  const plans = (c, g) => { const k = c.k || g.length, blocks = Array.isArray(c.blocks) ? c.blocks.length : c.blocks;
    return c.id === 'splitsex' && k === 2 && c.summary === 'mean' && c.sexWithin === true && !c.start && !blocks && !c.reps && !c.period && !c.mixed && !c.family; };
  const planWords = (id, o, tr) => (id === 'splitsex' ? tr("One value per holder (the mean of its two sex means), then Welch's t test, two-sided; and the female-minus-male difference in each holder compared between the sides (Welch's t test), reported beside it") : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, one comparison; the sex difference reported beside it, fixed in advance', { a: alpha }), comparisons: tr('One comparison, and the sex difference beside it') });

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, D, s, alpha) {
    const m = pr.main, it = pr.interaction, names = pr.main.groups.map(g => g.name), lv = pr.sexLevels || ['F', 'M'];
    return { pr, m, it, D, s, alpha: alpha || m.test.alpha || 0.05, A: names[1], B: names[0], lv, holder: (D.holder || 'holder').toLowerCase(), y: colName(D.measureCol) || D.measure, unit: (/\(([^)]*)\)\s*$/.exec(String(D.measureCol || '')) || ['', ''])[1] };
  }
  const holdersOf = x => (x.pr.counts && x.pr.counts.holdersByGroup) || [0, 0];
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each difference with its CI and P; the one value per holder, Welch's t
     test, t and Hedges' g are in All the details. The report keeps the full words. */
  function words(x, tr, f, plain) {
    const { m, it, A, B } = x, e = m.effect, t = m.test, sig = t.p < x.alpha, y = cap(x.y), u = x.unit ? NB + x.unit : '';
    const lead = sig && e.estimate > 0 ? tr('{y} was higher under {a} than under {b}', { y, a: A, b: B }) : sig && e.estimate < 0 ? tr('{y} was lower under {a} than under {b}', { y, a: A, b: B }) : tr('{y} did not differ significantly between {b} and {a}', { y, a: A, b: B });
    const inner = tr("(mean difference, {a} minus {b}: {d}, 95% CI {lo} to {hi}; Welch's t test on one value per {h}, the mean of its two sex means, t({df}) = {t}, {pp})", { h: x.holder, a: A, b: B, d: f(e.estimate, 2) + u, lo: f(e.ci[0], 2), hi: f(e.ci[1], 2) + u, df: f(t.df, 1), t: f(t.value, 2), pp: pEq(t) });
    if (plain) {
      const out = [R.P.bound(R.sciLine(lead, tr('(mean difference, {a} minus {b}: {d}, 95% CI {lo} to {hi}, {pp})', { a: A, b: B, d: f(e.estimate, 2) + u, lo: f(e.ci[0], 2), hi: f(e.ci[1], 2) + u, pp: pEq(t) })))];
      if (it && it.ok) { const ie = it.effect, im = it.groups;
        out.push(R.P.bound(tr('The prespecified sex difference within {h} ({f} minus {mm}) averaged {db} under {b} and {da} under {a} (difference, {a} minus {b}: {d}, 95% CI {lo} to {hi}, {pp}).', { h: plural(x.holder), f: x.lv[0], mm: x.lv[1], a: A, b: B, db: f(im[0].mean, 2) + u, da: f(im[1].mean, 2) + u, d: f(ie.estimate, 2) + u, lo: f(ie.ci[0], 2), hi: f(ie.ci[1], 2) + u, pp: pEq(it.test) }))); }
      return out;
    }
    const out = [R.sciLine(lead, inner)], g = m.standardised;
    if (g && fin(g.estimate)) out.push(tr("Hedges\u2019 g was {g} (95% CI {lo} to {hi}).", { g: f(g.estimate, 2), lo: f(g.ci[0], 2), hi: f(g.ci[1], 2) }));
    if (it && it.ok) { const ie = it.effect, im = it.groups;
      out.push(tr("The prespecified sex difference within {h} ({f} minus {mm}) averaged {db} under {b} and {da} under {a} (difference, {a} minus {b}: {d}, 95% CI {lo} to {hi}; Welch's t({df}) = {t}, {pp}).",
        { f: x.lv[0], mm: x.lv[1], h: plural(x.holder), a: A, b: B, db: f(im[0].mean, 2) + u, da: f(im[1].mean, 2) + u, d: f(ie.estimate, 2) + u, lo: f(ie.ci[0], 2), hi: f(ie.ci[1], 2) + u, df: f(it.test.df, 1), t: f(it.test.value, 2), pp: pEq(it.test) })); }
    return out;
  }
  function checkLines(x, tr) {
    const c = x.pr.counts || {}, out = [], [nb, na] = holdersOf(x);
    out.push([tr('Unit'), tr('the {h}: what was given reached the whole {h}, so each {h} counts once ({nb} under {b}, {na} under {a})', { h: x.holder, nb, na, a: x.A, b: x.B })]);
    out.push([tr('{H} with one sex only', { H: cap(plural(x.holder)) }), c.holdersLeftOut ? tr('{n} left out of both tests', { n: c.holdersLeftOut }) : tr('none')]);
    const sw = (x.m.checks || []).find(k => k.method === 'shapiro_wilk');
    if (sw) out.push([tr('Normality of the {h} values', { h: x.holder }), sw.outcome === 'no_departure' ? tr('consistent with a normal distribution (Shapiro-Wilk W = {w})', { w: sw.value.toFixed(2) }) : sw.outcome === 'departure' ? tr('not consistent with a normal distribution (Shapiro-Wilk W = {w})', { w: sw.value.toFixed(2) })
      : tr('not checked: {n} or more in each group are needed to judge it', { n: sw.needsPerGroup || sw.needs || 8 })]);
    if (x.pr.interactionNote && x.pr.interactionNote.provisional) out.push([tr('Sex difference interval'), tr('a Welch interval on the {h} differences; given as provisional', { h: x.holder })]);
    return out;
  }

  /* ---------------- the figure: each holder's value by side ---------------- */
  function make(kit, x, size) {
    const F = (kit.root || root).TallyFigures, tr = kit.tr;
    if (!F || !F.make) return null;
    if (!F.make.preset && (kit.root || root).TALLY_FIGURE_PRESET) F.make.preset = (kit.root || root).TALLY_FIGURE_PRESET;
    const yTitle = x.unit ? `${x.y} (${x.unit})` : x.y;
    return F.make(Object.assign({ graph: 'dots', key: { show: false }, comparisons: 'none', points: { spread: 'jitter' } }, size ? { size } : {}), { groups: x.D.groups.map(g => ({ name: g.name, values: g.values })), yTitle, xTitle: x.D.groupCol || null });
  }
  const caption = (x, tr) => { const [nb, na] = holdersOf(x); return tr('{y} of each {h}: the mean of its {f} and {m} means, by what was given (n = {nb} and {na} {hs}). Each dot is one {h}. Bracket: mean and 95% CI.', { y: x.y, h: x.holder, f: x.lv[0], m: x.lv[1], nb, na, hs: plural(x.holder) }); };

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr, PL } = kit, f = (v, d) => kit.f(v, d).replace('-', '−'), R0 = p.result, x = facts(R0.primary.result, R0.data, PL().subj(p.plan.answers), R0.planned && R0.planned.alpha);
    const mg = x.m.groups, ig = x.it && x.it.ok ? x.it.groups : null, u = x.unit;
    const heads = [x.D.groupCol || tr('Group'), cap(plural(x.holder)), u ? tr('Mean ({u})', { u }) : tr('Mean'), u ? tr('SD ({u})', { u }) : tr('SD'), tr('{f} minus {m}', { f: x.lv[0], m: x.lv[1] })];
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, heads.map(h => el('th', { text: h })))),
      el('tbody', {}, mg.map((g, i) => el('tr', {}, [g.name, String(g.n), f(g.mean, 2), f(g.sd, 2), ig ? f(ig[i].mean, 2) : ''].map(c => el('td', { text: c }))))));
    const ck = checkLines(x, tr), r = make(kit, x);
    const fig = !r ? el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') })) : !r.ok ? el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(r.reason, tr) }))
      : el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)), kit.editLink ? kit.editLink() : null);
    return { words: words(x, tr, f, true), table: el('div', {}, table, el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c[0] + ': ' }), c[1] + '.')))), figure: fig };
  }
  function details(p, kit) {
    const { el, tr, f, kv, PL } = kit, R0 = p.result, x = facts(R0.primary.result, R0.data, PL().subj(p.plan.answers), R0.planned && R0.planned.alpha), m = x.m, it = x.it;
    const row = (name, r) => [name, `${f(r.effect.estimate, 2)}, 95% CI ${f(r.effect.ci[0], 2)} ${tr('to')} ${f(r.effect.ci[1], 2)}; t(${f(r.test.df, 2)}) = ${f(r.test.value, 2)}; P = ${R.P.text(r.test.p, r.test.shown, r.test.belowFloor)}`];
    const test = [el('h3', { text: tr('Test') }), kv([[tr('Test'), planWords('splitsex', {}, tr)], [tr('Significance level'), String(m.test.alpha || x.alpha)]]),
      el('h3', { text: tr('Estimate') }), kv([row(tr('{a} − {b}, {h} values', { a: x.A, b: x.B, h: x.holder }), m), m.standardised ? [tr("Hedges' g"), `${f(m.standardised.estimate, 2)}, 95% CI ${f(m.standardised.ci[0], 2)} ${tr('to')} ${f(m.standardised.ci[1], 2)}`] : null,
        it && it.ok ? row(tr('Sex difference ({f} − {mm}), {a} − {b}', { f: x.lv[0], mm: x.lv[1], a: x.A, b: x.B }), it) : null,
        it && it.ok ? [tr('Sex difference'), tr('fixed in advance and reported beside the main result')] : null].filter(Boolean))];   /* off the Result page since plain words (science review, 6 Dec 2026) */
    return { data: [], test };
  }

  /* ---------------- the report (registry.js reportDoc, as families/mixed.js) ---------------- */
  function ofReport(c, kit) {
    const ms = c.measures || (c.plan && c.plan.measures) || [], m = ms[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !pr.main || !pr.main.ok) return null;
    const D = { groups: r.input.groups, measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, holder: (r.unit && r.unit.column) || '', groupCol: '' };
    return facts(pr, D, { one: c.one, many: c.many }, c.alpha);
  }
  const fx = (kit, v) => (kit.fixed ? kit.fixed(v, 2) : (fin(v) ? v.toFixed(2) : ''));
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return { tables: [], paragraphs: [] };
      const ig = x.it && x.it.ok ? x.it.groups : null;
      return { tables: [{ columns: [tr('Group'), 'n', tr('Mean'), tr('SD'), tr('{f} minus {m}', { f: x.lv[0], m: x.lv[1] })], rows: x.m.groups.map((g, i) => [g.name, String(g.n), fx(kit, g.mean), fx(kit, g.sd), ig ? fx(kit, ig[i].mean) : '']) }],
        paragraphs: [words(x, tr, (v, d) => (fin(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : '')).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')] };
    },
    figure: (c, kit) => { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: x ? caption(x, kit.tr) : '' }; },
    testRow: (c, { tr }) => tr("One value per holder, the plain mean of its female and male means (each sex weighted equally), compared between the sides by Welch's t test, two-sided; beside it, fixed in advance, the female-minus-male difference in each holder compared between the sides by Welch's t test (the split-plot test of the interaction reduced to one value per holder; Matthews and others 1990). Holders with one sex only are left out of both"),
    methodsFirst(c, kit) {
      const x = ofReport(c, kit); if (!x) return null;
      const [nb, na] = holdersOf(x), v = { n: c.total + (c.missing || 0), who: c.who, h: x.holder, k: nb + na, nb, na, a: x.A, b: x.B };
      return kit.rich('{n} {who} in {k} groups of a {h}, both sexes in each, {nb} under {b} and {na} under {a}.', v);
    },
    usedSentence(c, kit) { const x = ofReport(c, kit), left = x && x.pr.counts ? x.pr.counts.holdersLeftOut : 0; return left ? kit.tr('{n} with one sex only were left out of both tests.', { n: left }) : kit.tr('Every holder held both sexes and was used.'); },
    tableTitle: (c, kit, { rows, what }) => kit.tr('The {n} rows, several to a holder: {what}.', { n: rows, what }),
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      return checkLines(x, tr).map(([h, t]) => row(h, cap(t))).concat([row(tr('Several comparisons'), tr('One main comparison; the sex difference is reported beside it, fixed in advance, and never decides the main result'))]);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      const e = x.m.effect, g = x.m.standardised, out = [row(tr('Mean difference'), tr('{a} − {b}: {d} (95% CI {lo} to {hi}), on the {h} values', { a: x.A, b: x.B, d: fx(kit, e.estimate), lo: fx(kit, e.ci[0]), hi: fx(kit, e.ci[1]), h: x.holder }))];
      if (g && fin(g.estimate)) out.push(row(tr("Hedges' g"), tr('{g} (95% CI {lo} to {hi})', { g: fx(kit, g.estimate), lo: fx(kit, g.ci[0]), hi: fx(kit, g.ci[1]) })));
      if (x.it && x.it.ok) out.push(row(tr('Sex difference between the sides'), tr('{d} (95% CI {lo} to {hi}, provisional)', { d: fx(kit, x.it.effect.estimate), lo: fx(kit, x.it.effect.ci[0]), hi: fx(kit, x.it.effect.ci[1]) })));
      return out;
    },
    draw(inp, pageW, { tr, root: W }) {
      const x = ofReport(inp, { tr }), r = x ? make({ tr, root: W || root }, x) : null;
      if (!r || !r.ok || !r.svg) return { ok: false, reason: tr('no figure is drawn for this test') };
      const vb = /viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/.exec(r.svg), w = Math.min(pageW || 90, 90), h = vb ? Math.round(w * Number(vb[2]) / Number(vb[1]) * 10) / 10 : 70;
      return { ok: true, svg: r.svg.replace(/<svg(?![^>]*\swidth=)/, `<svg width="${w}mm" height="${h}mm"`), page: { w, h } };
    },
  };

  R.register({ id: 'splitsex', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, gather, screen, reportDoc });
})(typeof window !== 'undefined' ? window : globalThis);

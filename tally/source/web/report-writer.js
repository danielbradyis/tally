// Tally's text engine: writes the report, the supplementary information (SI) and the ARRIVE checklist from a plan,
// the engine adapter's results and a short summary of the data. No screens and no statistics here: every number is
// read from the engine's results unchanged (source/web/engine-adapter.js), then worded in plain language.
// Wording: the round 20 pictures (docs/mockups/round20-2026-11-22/, S-1, S-1p, S-9, S-9p) and Daniel's rounds 20 to 22
// (docs/design/DESK-CRITIQUE-2026-11-21.md): every SI line says what was found, what it means and what was done;
// rejected tests are not listed; what the inputs do not hold is written "not known", never invented.
//
//   const W = window.TallyReportWriter;
//   W.report(plan, results, data)  -> { title, sections: [plan, methods, results], figure }
//   W.si(plan, results, data)      -> { title, subtitle, sections: [how, checks, robust, effect, data, software], table }
//   W.arrive(plan, results, data)  -> the ARRIVE rows from window.TallyArrive.fill, fed from the same inputs
//   W.runsLine(runs)               -> one plain line when the test was run more than once or changed, else ''
//   W.runsTable(runs)              -> { heading, columns, rows }: every run in order; null with fewer than two
//   W.text(x)                      -> the plain text of a Text, a section or a whole document (for tests and search)
//
// plan: { title, species, latin, unit: { one, many }, housing: 'alone'|'shared', kept, factor: { one, many, on, arrive },
//         measures: [{ key, name, unit, calc, formula, define, decimals }], primary, question, sealed: { at, fingerprint, dataEntered },
//         noControl, direction, smallest, power, strain, sex }
// results: { <measure key>: the adapter's analyse() result }, in the order of plan.measures
// data: { entered, ids, measuredNoun, measured: [names], leftOut: [{ id, group, entirely, from, reason }],
//         software: { tally, rules }, table: { columns: [{ name, unit }], rows: [[...]] },
//         runs: [{ at, test, name, alpha, control, pairs, p, shown, dataSha, reason }] (optional; every run, oldest first),
//         tallysChoice: { id, name } (optional; the test run was picked from the list of tests and this was Tally's choice: id null when there was none) }
//
// A Text is a string or an array of runs (a string, or { text, italic: true }). Every run is data: escape it before
// it reaches a page. Every visible word goes through tr() (office/i18n/README.md): the English text is the key.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';

  /* ---------------- words: tr(), trn() and rich text ---------------- */
  const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (own(vars, k) ? String(vars[k]) : m));
  function tr(text, vars) {
    const t = root.TALLY_STRINGS;
    const s = own(t, text) && typeof t[text] === 'string' ? t[text] : text;
    return vars ? fill(s, vars) : s;
  }
  const trn = (n, one, other, vars) => tr(n === 1 ? one : other, Object.assign({ n }, vars));
  // rich(): like tr(), but a value { italic: 'P' } (or a runs array) becomes its own run, so italics survive translation
  function rich(text, vars) {
    const s = tr(text), out = [];
    let last = 0;
    s.replace(/\{(\w+)\}/g, (m, k, at) => {
      if (at > last) out.push(s.slice(last, at));
      const v = own(vars, k) ? vars[k] : m;
      if (v && typeof v === 'object' && !Array.isArray(v) && own(v, 'italic')) out.push({ text: String(v.italic), italic: true });
      else if (Array.isArray(v)) out.push(...v);
      else out.push(String(v));
      last = at + m.length;
      return m;
    });
    if (last < s.length) out.push(s.slice(last));
    return merge(out);
  }
  const merge = runs => runs.reduce((a, r) => {
    if (typeof r === 'string' && typeof a[a.length - 1] === 'string') a[a.length - 1] += r; else if (r !== '') a.push(r);
    return a;
  }, []);
  const I = s => ({ italic: s });
  const P = I('P');
  function text(x) {
    if (x == null) return '';
    if (typeof x === 'string') return x;
    if (Array.isArray(x)) return x.map(text).join(typeof x[0] === 'object' && x[0] && (x[0].heading || x[0].id) ? '\n' : '');
    if (own(x, 'italic') && !own(x, 'text')) return String(x.italic);
    if (own(x, 'text')) return String(x.text);
    const parts = [];
    for (const k of ['title', 'subtitle', 'label', 'heading']) if (own(x, k)) parts.push(text(x[k]));
    for (const p of x.paragraphs || []) parts.push(text(p));
    if (x.columns) parts.push(x.columns.map(text).join(' | '));
    for (const r of x.rows || []) parts.push(Array.isArray(r) ? r.map(text).join(' | ') : text(r.label) + ': ' + text(r.value));
    for (const t of x.tables || []) parts.push(text(t));
    if (x.caption) parts.push(text(x.caption));
    for (const s of x.sections || []) parts.push(text(s));
    if (x.figure) parts.push(text(x.figure));
    if (x.table) parts.push(text(x.table));
    if (x.value !== undefined && !own(x, 'label')) parts.push(text(x.value));
    return parts.filter(Boolean).join('\n');
  }

  /* ---------------- numbers, as the pictures show them ---------------- */
  const MINUS = '−';
  /* a value that is not zero is never written as 0.00: it gets enough decimals for 2 significant figures (trial-gaps c, 5 Dec 2026) */
  const placesFor = (x, dp) => (x !== 0 && Math.abs(x) < 0.5 * Math.pow(10, -dp) ? Math.min(12, Math.max(dp, 1 - Math.floor(Math.log10(Math.abs(x))))) : dp);
  const fixed = (x, dp) => { if (!Number.isFinite(x)) return tr('not known'); const k = placesFor(x, dp); return (x < 0 ? MINUS : '') + Math.abs(x).toFixed(k); };
  // P: 4 decimals, trailing zeros dropped (0.0047, 0.013, 0.9875); below 0.001 as "< 0.001", as tables print it (job figure-words, 5 Dec 2026; registry.js P.cell)
  const fmtP = p => !Number.isFinite(p) ? tr('not known') : p < 0.001 ? '< 0.001' : p.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  // P as the Result page shows it (the engine's shown string, registry.js P.text); fmtP only where the engine gave none (Daniel, 2 Dec 2026)
  const fmtT = t => (t && typeof t.shown === 'string' && t.shown ? (fams() ? fams().P.text(t.p, t.shown, t.belowFloor) : t.shown) : t && Number.isFinite(t.p) && t.p < 0.001 && fams() ? fams().P.text(t.p, t.p >= 1e-4 ? String(Number(t.p.toPrecision(2))) : t.p.toExponential(1)) : fmtP(t && t.p));
  /* the Results sentence's P, as the Result page words it: two significant figures ("0.066", "> 0.99"); a P under 0.001 keeps fmtT's form */
  const fmtR = t => (t && Number.isFinite(t.p) && t.p >= 0.001 && t.belowFloor !== true && fams() ? fams().P.two(t.p, t.shown, t.belowFloor) : fmtT(t));
  /* the same P in a table cell: "< 0.001" below 0.001 (registry.js P.cell) */
  const fmtC = t => (t && typeof t.shown === 'string' && t.shown ? (fams() ? fams().P.cell(t.p, t.shown, t.belowFloor) : t.shown) : fmtP(t && t.p));
  // "P = 0.0047", but "P < 0.0001": no "=" before a bound or before "not known" (runs: strings and italic runs)
  const bound = runs => (typeof runs === 'string' ? runs.replace(/= (?=[<>])/g, '') : runs.map(r => (typeof r === 'string' ? r.replace(/= (?=[<>])/g, '') : r)));
  /* a sentence's "P = < 0.001 (0.00042)" as "P < 0.001 (0.00042)", square inside brackets (registry.js P.bound), over a whole paragraph's runs */
  /* a main line of the Report never carries a P in powers of ten ("P < 0.001 [4.2 × 10⁻⁵]"): "P < 0.001" stands; the exact value is in the supplementary information (Daniel, 13 Dec 2026) */
  const noSci = s => String(s).replace(/(<[ \u00a0]0\.001)[ \u00a0](?:\[[^\]]*×[^\]]*\]|\([^()]*×[^()]*\))/g, '$1');
  const boundAll = runs => { const B = fams() && fams().P.bound; if (!B) return bound(runs); if (typeof runs === 'string') return noSci(B(runs));
    if (!Array.isArray(runs)) return runs; let seen = ''; return runs.map(r => { if (typeof r !== 'string') { seen += text(r); return r; } const all = B(seen + r); const out = all.slice(B(seen).length); seen += r; return noSci(out); }); };
  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const word = n => (n >= 0 && n <= 10 && n === Math.floor(n) ? tr(NUMBER_WORDS[n]) : String(n));
  const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const lowerFirst = s => (s && !/^.[A-Z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const list = a => (a.length < 2 ? (a[0] || '') : tr('{a} and {b}', { a: a.slice(0, -1).join(', '), b: a[a.length - 1] }));
  const range = ns => { const lo = Math.min(...ns), hi = Math.max(...ns); return lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }); };
  const NK = () => tr('not known');
  const NKcap = () => tr('Not known');

  /* ---------------- reading the inputs ---------------- */
  function context(plan, results, data) {
    plan = plan || {}; data = data || {}; results = results || {};
    const measures = (plan.measures || []).filter(m => m && results[m.key] && results[m.key].ok);
    const first = measures.length ? results[measures[0].key] : null;
    const groups = first ? first.input.groups.map(g => g.name) : (plan.groups || []);
    const unit = plan.unit || {};
    const one = unit.one || tr('unit'), many = unit.many || tr('units');
    const factor = plan.factor || {};
    const prim = first && first.primary && first.primary.result;
    const alpha = prim && prim.test && Number.isFinite(prim.test.alpha) ? prim.test.alpha : 0.05;
    const ns = first ? first.input.groups.map(g => g.values.length) : [];
    const missing = first ? first.input.missing.reduce((a, m) => a + m.count, 0) : 0;
    const leftMissing = first && first.unit && Number.isInteger(first.unit.leftMissing) ? first.unit.leftMissing : 0;
    /* the test is the one the engine ran (the adapter's primary.test), never assumed; each group against one group
       (the control) is read from the engine's own record of the comparisons it made */
    const tid = first && first.primary ? first.primary.test : null;
    /* the rank flag, the control group and the names of the test behind each pair's P are the test's family's (words.about) */
    const ab = words(tid, groups.length).about(tid, prim, groups, KIT);
    const kind = tid != null && fams() && fams().test(tid) ? fams().test(tid).input.kind : null, within = (kind === 'paired' || kind === 'repeated') && tid !== 'mixedanova';
    const pairVars = ['regression', 'pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'partial_correlation', 'mardia', 'box_m', 'lin_ccc', 'deming', 'passing_bablok'].includes(tid);
    const c = {
      test: tid, rank: ab.rank, shift: ab.shift, control: ab.control, worded: tid == null || worded(tid),
      plan, results, data, measures, groups, one, many, alpha, ns, missing, leftMissing,
      /* the species and the word for the units, said once: "20 plants", never "20 plants plants" (a species that is the unit word is left out) */
      who: fams().who(plan.species, one, many),   /* "fruit flies", never "fruit flies flies" (registry.js who) */
      k: groups.length, total: within ? ns.reduce((a, b) => a + b, 0) : pairVars ? (ns.length ? Math.max(...ns) : 0) : Number.isInteger(ab.units) ? ab.units : ns.reduce((a, b) => a + b, 0),
      /* the units analysed: within subjects (paired, repeated) or X-Y variables (regression/correlation) each row is one unit, never summing X+Y cells */
      units: Number.isInteger(ab.units) ? ab.units : (within || pairVars) ? (ns.length ? Math.max(...ns) : 0) : ns.reduce((a, b) => a + b, 0), within,
      fOne: factor.one || tr('group'), fMany: factor.many || tr('groups'), on: factor.on || tr('in'),
      /* the same subjects at every level: a level is an occasion or a condition, never a group of different subjects, so it is "at Time 1" or "under caffeine" ('' for independent groups) */
      lvl: within ? (factor.on && factor.on !== tr('in') ? factor.on : /\b(time|times|visit|visits|day|days|week|weeks|month|months|year|years|hour|hours|minute|minutes|session|sessions|occasion|occasions|test|tests|trial|trials|stage|stages|period|periods|round|rounds|wave|waves|point|points|follow-?up|baseline|before|after)\b/i.test([factor.one, factor.many, (data && data.groupCol) || '', ...(groups || [])].join(' ')) ? tr('at') : tr('under')) : '',
      kept: plan.kept || tr('kept'), alone: plan.housing === 'alone', sealed: plan.sealed && plan.sealed.at ? plan.sealed : null,
      testThe: ab.testThe, testName: ab.testName, ownShape: ab.ownShape === true, meanName: ab.meanName, kind,
      /* a family whose pairs carry another standardised effect names it and its SD (repeated measures: Hedges' gz; effect-gaps, 5 Dec 2026) */
      gName: ab.gName, gSd: ab.gSd,
      /* several inside one holder (larvae in cages): the holder is the unit (plan.unit), the ones inside it said once (report-page.js inputs) */
      nest: plan.nested && Number.isInteger(plan.nested.rows) && Number.isInteger(plan.nested.holders) ? plan.nested : null,
    };
    if (c.nest) c.who = many;
    /* the analysis ledger (handover.js): each outcome's own entered, analysed and omitted units. Used for every outcome or for none
       (a hand-made data object, a nested or rate design, a ledger that disagrees with the engine keep the old counts exactly) */
    c.ledgerOn = !c.nest && !plan.rate && measures.length > 0 && measures.every(m => !!ledOf(c, m));
    c.entered = c.ledgerOn ? ledOf(c, measures[0]).entered : Number.isFinite(data.entered) ? data.entered : null;
    /* the ledger's own sentences are used (a mark, a unit without group, or outcomes that differ): families read this to say the units entered once */
    c.ledgerWords = c.ledgerOn && !ledPlain(c);
    c.nsAll = c.ledgerOn ? [].concat(...measures.map(m => outNs(c, m))) : c.ns;
    /* a family whose unit is not the plan's subject names it (families/doe.js: a run of a designed experiment): reportDoc.unitWords(c, kit) { one, many } */
    const dw = tid == null ? null : docOf(tid);
    if (dw && typeof dw.unitWords === 'function') { const u = dw.unitWords(c, KIT) || {}; if (u.one && u.many) Object.assign(c, { one: u.one, many: u.many, who: u.many }); }
    /* a family may name what a "group" is for its test (two factors: each combination of the two): words.names(c, kit) { fOne, fMany } */
    const w = tid == null ? null : words(tid, groups.length);
    if (w && w.names && c.worded) Object.assign(c, w.names(c, KIT) || {});
    return c;
  }
  /* a family may word a section of the report or of the supplementary information itself: words.section(id, c, kit) gives the
     section to use in place of the built one (id: methods, results, figure, checks, robust, effect or data), or null to keep it; the built
     one is made only when the family gives none (build is a function) */
  const sectionOf = (id, c, build) => { const w = words(c.test, c.k), got = w && w.section ? w.section(id, c, KIT) : null; return got || build(); };
  /* the tests the report has words for: those a family file registers with report: true (families/registry.js). Any
     other test is said to have no wording yet; the report never words it as another test (job report-test, 29 Nov 2026). */
  const fams = () => root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./families/registry.js') : null);
  /* a family whose report is its own sections (families/registry.js, reportDoc), else null */
  const docOf = id => { const R = fams(), F = R && R.of(id); return F && F.reportDoc ? F.reportDoc : null; };
  const worded = id => { const R = fams(), t = R ? R.test(id) : null; return !!(t && t.report); };
  /* the report's words for a test: its family's report hook (families/registry.js); a test without one (or no test)
     takes the words of the family of plans made before the question flow, as the report always did */
  function words(tid, k) {
    const R = fams(), F = R && R.of(tid);
    if (F && F.report) return F.report;
    const O = R && R.of(R.oldPlan(k));
    return O && O.report ? O.report : null;
  }
  const familyWords = (tid, k) => words(tid, k);   /* resultsSection has a local `words` of its own */
  const noWords = c => tr('The report has no wording yet for this test ({test}), so its result is not written here. The Result page shows it.', { test: testName(c.test) ? tr(testName(c.test)) : String(c.test).slice(0, 40) });
  const R = (c, m) => c.results[m.key];
  const dp = m => (Number.isInteger(m.decimals) ? Math.max(2, m.decimals) : 3);
  const withUnit = m => (m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name);
  const inText = m => m.inText || lowerFirst(m.name);

  // every pair of groups, as { i, j, diff (group j minus group i), ci, p }, ordered neighbours first: (0,1), (1,2), (0,2)
  function orderPairs(list) { return list.sort((a, b) => (a.j - a.i) - (b.j - b.i) || a.i - b.i); }
  /* dir: which group is higher, +1 the later group (j), -1 the earlier (i), 0 not known. `way` is the direction of
     of[0] over of[1]. For a difference in means it is the sign of the difference. For a rank test it is read from the
     ranks, never from the sign of the typical (Hodges-Lehmann) difference, which can be 0, or of the other sign, while
     the ranks differ clearly (tied values; science review of 29 Nov 2026): Mann-Whitney from the probability of
     superiority against 0.5 (the same as U against n1 n2 / 2), Kruskal-Wallis from the sign of Dunn's z. */
  function norm(of, estimate, ci, p, names, way) {
    let [x, y] = of.map(v => (typeof v === 'number' ? v : names.indexOf(v)));
    const flip = x < y, i = Math.min(x, y), j = Math.max(x, y);
    const d = Number.isFinite(estimate) ? (flip ? -estimate : estimate) : NaN;
    const c = Array.isArray(ci) ? (flip ? [-ci[1], -ci[0]] : ci.slice()) : null;
    const w = way === undefined ? d : Number.isFinite(way) ? (flip ? -way : way) : NaN;
    return { i, j, diff: d, ci: c, p, dir: w > 0 ? 1 : w < 0 ? -1 : 0 };
  }
  /* the direction of a rank test's pair from the ranks: the family's (families/independent.js rankWay), kept here for the
     writer's callers: undefined for a test whose family has none */
  function rankWay(test, res, q, names) { const R = fams(), F = R && R.of(test); return F && F.report && F.report.rankWay ? F.report.rankWay(test, res, q, names) : undefined; }
  /* every pair of a result (the planned test's or one of its extra checks), as the planned test's (tid) family reads it */
  function pairs(entry, names, tid) {
    const w = words(tid, names.length), out = w ? w.pairs(entry, names, KIT) : null;
    /* two groups: the one pair's P is the test's own, so it carries the engine's shown P */
    const tt = entry && entry.result && entry.result.test;
    if (out && out.length === 1 && names.length === 2 && tt && typeof tt.shown === 'string' && out[0].p === tt.p) Object.assign(out[0], { shown: tt.shown, belowFloor: tt.belowFloor });
    return out ? orderPairs(out) : null;
  }
  /* "in the female group" where the groups are what the ones measured were (sex, strain), "on Blend" where they were given something */
  const byGroup = (c, g) => c.lvl ? tr('{on} {g}', { on: c.lvl, g }) : (c.on === tr('in') ? tr('{on} the {g} group', { on: c.on, g }) : tr('{on} {g}', { on: c.on, g }));
  const pairWords = (c, q) => (!c.lvl && c.on === tr('in') ? tr('the {a} and {b} groups', { a: c.groups[q.i], b: c.groups[q.j] }) : pairName(c, q));
  const pairName = (c, q) => tr('{a} and {b}', { a: c.groups[q.i], b: c.groups[q.j] });
  const sigKey = (c, list) => list.filter(q => q.p < c.alpha).map(q => q.i + '-' + q.j).sort().join(',');

  /* ---------------- shared sentences ---------------- */
  // "Silk productivity was higher on Blend and on Pellet than on Leaf; Blend and Pellet did not differ significantly."
  /* the numbers of a pair, as the Result page gives them (families/independent.js view): the difference (the later group
     minus the earlier) with its 95% CI, the pair's own statistic where the engine gives one, and its P (Holm-adjusted for
     three or more groups, said once after the sentences). Runs, so that P stays italic. */
  function pairNumbers(c, m, q, first) {
    /* the pair's own statistic, in the words of the test's family (families/*.js report.pairStat), '' when it gives none */
    const own = words(c.test, c.k), d = dp(m);
    const stat = own && typeof own.pairStat === 'function' ? own.pairStat(c.test, R(c, m).primary.result, q, c.groups, KIT) || '' : '';
    const u = !m.unit ? '' : m.unit === '%' ? ' ' + tr('percentage points') : ' ' + m.unit;   /* a space, as the Result page writes it ('{d} {du}') */
    /* Hedges' g with its 95% CI beside the difference (report-figures, 5 Dec 2026: "effect sizes always go in when they're there") */
    const g = !(q.g && Number.isFinite(q.g.estimate)) ? '' : c.gName ? (Array.isArray(q.g.ci) ? tr('{name} = {g}, 95% CI {lo} to {hi}; ', { name: c.gName, g: fixed(q.g.estimate, 2), lo: fixed(q.g.ci[0], 2), hi: fixed(q.g.ci[1], 2) }) : tr('{name} = {g}; ', { name: c.gName, g: fixed(q.g.estimate, 2) }))
      : (Array.isArray(q.g.ci) ? tr("Hedges' g = {g}, 95% CI {lo} to {hi}; ", { g: fixed(q.g.estimate, 2), lo: fixed(q.g.ci[0], 2), hi: fixed(q.g.ci[1], 2) }) : tr("Hedges' g = {g}; ", { g: fixed(q.g.estimate, 2) }));
    const v = { md: first === false ? '' : c.shift ? tr('Hodges-Lehmann estimate of the difference, ') : c.rank ? tr('typical difference, ') : tr('mean difference, '), b: c.groups[q.j], a: c.groups[q.i], d: fixed(q.diff, d), u, lo: q.ci ? fixed(q.ci[0], d) : '', hi: q.ci ? fixed(q.ci[1], d) : '', stat, P, p: fmtR(q), g };
    if (!Number.isFinite(q.diff)) return bound(rich('{g}{stat}{P} = {p}', v));
    /* an analysis on logs: the difference is of logs, so the ratio of geometric means is what is reported, with no unit */
    if (q.ratio && Number.isFinite(q.ratio.estimate)) {
      const rv = Object.assign({}, v, { r: fixed(q.ratio.estimate, 2), rlo: Array.isArray(q.ratio.ci) ? fixed(q.ratio.ci[0], 2) : '', rhi: Array.isArray(q.ratio.ci) ? fixed(q.ratio.ci[1], 2) : '', md: first === false ? '' : tr('ratio of geometric means, ') });
      return bound(rich((Array.isArray(q.ratio.ci) ? '{md}{b} over {a}: {r}, 95% CI {rlo} to {rhi}; ' : '{md}{b} over {a}: {r}; ') + '{g}{stat}{P} = {p}', rv));
    }
    const hl = '';
    /* a rank test of two groups names each group's median, the higher group first, ahead of the shift (a shift of 0 beside "higher" is read from them) */
    const rg = c.rank && c.shift ? R(c, m).primary.result.groups : null, mi = q.dir > 0 ? [q.j, q.i] : [q.i, q.j];
    if (rg && first !== false && mi.every(i => rg[i] && Number.isFinite(rg[i].median))) v.md = tr('medians, {g1} {v1}, {g2} {v2}; ', { g1: c.groups[mi[0]], v1: fixed(rg[mi[0]].median, d) + u, g2: c.groups[mi[1]], v2: fixed(rg[mi[1]].median, d) + u }) + v.md;
    const est = c.rank ? (q.ci ? '{md}{b} minus {a}' + hl + ': {d}{u}, 95% CI {lo} to {hi}; ' : '{md}{b} minus {a}' + hl + ': {d}{u}; ')
      : (q.ci ? '{md}{b} minus {a}: {d}{u}, 95% CI {lo} to {hi}; ' : '{md}{b} minus {a}: {d}{u}; ');
    return bound(rich(est + '{g}{stat}{P} = {p}', v));
  }
  /* nums: the report's Results paragraph, which gives the numbers of every pair that did not differ significantly, as runs; else
     the short sentence (the supplementary information's rows, which carry the numbers beside it) */
  function findings(c, m, nums) {
    const ps = pairs(R(c, m).primary, c.groups, c.test);
    const name = m.name;
    if (!ps) return nums ? [tr('{name}: the result is not known.', { name })] : tr('{name}: the result is not known.', { name });
    if (!ps.length || ps.some(q => typeof q.p !== 'number' || !Number.isFinite(q.p))) return nums ? [tr('{name}: the comparison is not available.', { name })] : tr('{name}: the comparison is not available.', { name });
    const sig = ps.filter(q => q.p < c.alpha), not = ps.filter(q => !(q.p < c.alpha));
    const join = list => list.reduce((a, r, i) => a.concat(i ? ['; '] : [], r), []);
    if (!sig.length) {
      const pr = R(c, m) && R(c, m).primary && R(c, m).primary.result;
      const ov = pr && (pr.overall || pr.test);
      if (c.k > 2 && ov && Number.isFinite(ov.p) && ov.p < c.alpha) {
        return nums
          ? rich('The overall test found evidence of a difference across {groups}. No individual pair reached the {alpha} threshold after Holm adjustment ({numbers}).', { groups: c.fMany, alpha: c.alpha, numbers: join(not.map((q, i) => pairNumbers(c, m, q, i === 0))) })
          : tr('The overall test found evidence of a difference across {groups}. No individual pair reached the {alpha} threshold after Holm adjustment.', { groups: c.fMany, alpha: c.alpha });
      }
      return nums ? rich('{name} did not differ significantly between {groups} ({numbers}).', { name, groups: c.fMany, numbers: join(not.map((q, i) => pairNumbers(c, m, q, i === 0))) })
        : tr('{name} did not differ significantly between {groups}.', { name, groups: c.fMany });
    }
    const lows = new Map(), noWay = sig.filter(q => !q.dir);
    for (const q of sig) {
      if (!q.dir) continue;   /* a clear difference whose direction the result does not give is said without one */
      const lo = q.dir > 0 ? q.i : q.j, hi = q.dir > 0 ? q.j : q.i;
      if (!lows.has(lo)) lows.set(lo, []);
      lows.get(lo).push(hi);
    }
    const clauses = [...lows.keys()].sort((a, b) => a - b).map((lo, n) => tr('{name} was higher {his} than {on} {lo}', {
      name: n ? lowerFirst(name) : name,
      his: list(lows.get(lo).sort((a, b) => a - b).map(h => byGroup(c, c.groups[h]))),
      on: c.lvl || c.on, lo: !c.lvl && c.on === tr('in') ? tr('the {g} group', { g: c.groups[lo] }) : c.groups[lo] }));
    const rest = not.map(q => (nums ? rich('{pair} did not differ significantly ({numbers})', { pair: pairWords(c, q), numbers: pairNumbers(c, m, q) }) : tr('{pair} did not differ significantly', { pair: pairWords(c, q) })));
    const differed = noWay.map((q, n) => tr('{name} differed between {pair}', { name: n || clauses.length ? lowerFirst(name) : name, pair: pairWords(c, q) }));
    /* a two-group rank test: the shift and its CI beside the claim, as the other tests' pairs give theirs */
    const all = nums && ps.length === 1 && clauses.length === 1 && !differed.length && !rest.length
      ? [[clauses[0], ' (', ...pairNumbers(c, m, sig[0]), ')']] : clauses.concat(differed, rest);
    return nums ? merge(join(all).concat('.')) : all.join('; ') + '.';
  }
  function means(c, m) {
    return R(c, m).means.map((x, gi) => {
      const e = x.result && x.result.ok ? x.result.effect : null;
      return { name: x.name, mean: e ? e.estimate : NaN, ci: e && e.ci ? e.ci : [NaN, NaN], n: c.results[m.key].input.groups[gi].values.length };
    });
  }
  const meanCI = (m, g, first) => tr(first ? '{name} {mean} (95% CI {lo} to {hi})' : '{name} {mean} ({lo} to {hi})',
    { name: g.name, mean: fixed(g.mean, dp(m)), lo: fixed(g.ci[0], dp(m)), hi: fixed(g.ci[1], dp(m)) });
  const sds = (c, m) => R(c, m).primary.result.groups.map(g => (g.sd == null ? NaN : g.sd));   // the engine gives sd null for one value (was NaN)
  /* a plan made when the datasheet already held values (sealed.dataEntered) is never worded as fixed before the data
     and never as written "after the data were collected" (Daniel, 28 Nov 2026; TS-D-14): only "Plan written on
     [date]", the words and keys of plan-seal.js; '' when the date cannot be read */
  const afterData = c => !!(c.sealed && c.sealed.dataEntered);
  /* the plan's timing against the data is only claimed when it was recorded as 0; a plan with no record of it says so (B2) */
  const timingUnknown = c => !!(c.sealed && c.sealed.dataEntered === null);
  const planDay = at => { const d = /^\d{4}-\d\d-\d\d/.test(String(at)) ? new Date(at) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
  /* ---------------- the analysis ledger: each outcome's own counts ---------------- */
  /* the ledger of one outcome (data.ledgers[measure key], made by handover.js), or null: absent, broken or disagreeing with the engine */
  function ledOf(c, m) {
    const l = m && c.data && c.data.ledgers && typeof c.data.ledgers === 'object' ? c.data.ledgers[m.key] : null;
    return l && typeof l === 'object' && l.version === 1 && !l.error && l.consistent !== false && Number.isFinite(l.entered) && Number.isFinite(l.analysed) && l.omitted && Number.isFinite(l.omitted.total) ? l : null;
  }
  /* the units analysed in each group for one outcome: its own result, in the order of the groups (the first outcome's, as before, with no ledger) */
  function outNs(c, m) {
    if (!c.ledgerOn && c.ns) return c.ns;
    const r = R(c, m), gs = r && r.input && Array.isArray(r.input.groups) ? r.input.groups : null;
    if (!gs) return c.ns;
    return c.groups.map((g, i) => { const q = gs.find(x => x.name === g) || gs[i]; return q && Array.isArray(q.values) ? q.values.length : 0; });
  }
  const differ = lists => lists.some(a => a.length !== lists[0].length || a.some((v, i) => v !== lists[0][i]));
  const unassignedWhy = k => (k === 'no_group' ? tr('because no group was given') : k === 'no_id' ? tr('because no ID was given') : k === 'no_holder' ? tr('because no holder was given') : k === 'no_date' ? tr('because no date was given') : '');
  /* why a unit was left out, in words (one fact, no number) */
  function ledWhy(u) {
    const t = String(u.text || '').trim();
    if (u.reason === 'excluded') return t ? tr('for {text}', { text: t }) : tr('because it was marked out in the datasheet');
    if (u.reason === 'unassigned') { const k = (u.reasons || []).find(x => unassignedWhy(x)); return k ? unassignedWhy(k) : tr('because it could not be assigned'); }
    if (u.reason === 'incomplete') return tr('because a reading was missing');
    return t ? tr("because a value was missing ('{text}')", { text: t.slice(0, 20) }) : tr('because a value was missing');
  }
  const LED_ORDER = ['excluded', 'unassigned', 'incomplete', 'blank'];
  /* what was left out of one outcome, grouped by reason: [{ n, why, ids }], excluded first, then unassigned, incomplete, blank */
  function ledParts(l) {
    const us = (Array.isArray(l.omittedUnits) ? l.omittedUnits : []).filter(u => u && LED_ORDER.includes(u.reason));
    const map = new Map();
    for (const u of us.slice().sort((a, b) => LED_ORDER.indexOf(a.reason) - LED_ORDER.indexOf(b.reason))) { const why = ledWhy(u); if (!map.has(why)) map.set(why, { n: 0, why, ids: [], reason: u.reason, text: String(u.text || '').trim() }); const e = map.get(why); e.n++; e.ids.push(String(u.id)); }
    const parts = [...map.values()];
    if (parts.reduce((a, p) => a + p.n, 0) === l.omitted.total) return parts;
    /* the units are not listed: the counts alone */
    return LED_ORDER.map(k => ({ n: l.omitted[k] || 0, why: ledWhy({ reason: k, text: '', reasons: [] }), ids: [], reason: k, text: '' })).filter(p => p.n > 0);
  }
  const wasOf = n => (n === 1 ? tr('was') : tr('were'));
  /* an exclusion is a decision, missing data a loss (CONSORT, ARRIVE 3b; science review 16 Dec 2026): only a mark is called excluded */
  const ledPhrase = p => (p.reason === 'excluded' ? tr('{n} {was} excluded {why}', { n: p.n, was: wasOf(p.n), why: p.why })
    : p.reason === 'unassigned' ? tr('{n} {was} left out {why}', { n: p.n, was: wasOf(p.n), why: p.why })
    : p.reason === 'incomplete' ? (p.n === 1 ? tr('1 was missing a reading') : tr('{n} were missing a reading', { n: p.n }))
    : p.text ? (p.n === 1 ? tr("1 had no value ('{text}')", { text: p.text.slice(0, 20) }) : tr("{n} had no value ('{text}')", { n: p.n, text: p.text.slice(0, 20) }))
    : p.n === 1 ? tr('1 had no value') : tr('{n} had no value', { n: p.n }));
  const ledPhrases = l => ledParts(l).map(ledPhrase);
  /* one outcome's used sentence without its first word's capital and without the entered lead */
  function ledBody(c, l) {
    const all = l.entered, used = l.analysed, ph = l.omitted.total > 0 ? list(ledPhrases(l)) : '';
    if (c.within) {
      if (c.k === 2) return l.omitted.total ? tr('{used} had complete pairs; {parts}', { used, parts: ph }) : tr('all {all} had complete pairs', { all });
      return l.omitted.total ? tr('{used} of {all} {many} had complete readings across all {k} {groups}; {parts}', { used, all, many: c.many, k: c.k, groups: c.fMany, parts: ph }) : tr('all {all} {many} had complete readings across all {k} {groups}', { all, many: c.many, k: c.k, groups: c.fMany });
    }
    return l.omitted.total ? tr('{used} of {all} {many} were used; {parts}', { used, all, many: c.many, parts: ph }) : tr('all {all} {many} were used', { all, many: c.many });
  }
  /* every outcome lost only blank or incomplete units, the same ones: the sentences the report always gave say it exactly, so they stay */
  const ledPlain = c => c.measures.every(m => { const l = ledOf(c, m), l0 = ledOf(c, c.measures[0]); return !l.omitted.excluded && !l.omitted.unassigned && l.analysed === l0.analysed && l.omitted.total === l0.omitted.total; });
  const ledSig = (c, l) => l.analysed + '|' + ledBody(c, l);
  /* the used sentence(s): one for every outcome that was treated alike, else one for each outcome by name */
  function ledUsedSentence(c) {
    const ls = c.measures.map(m => [m, ledOf(c, m)]);
    if (!ls.some(x => x[1].omitted.total > 0)) return '';
    /* the units entered are said once, in the first sentence of Methods (led0.entered, or families/paired.js methodsFirst reading c.entered) */
    const lead = '';
    if (ls.length === 1 || ls.every(x => ledSig(c, x[1]) === ledSig(c, ls[0][1]))) return lead + cap(ledBody(c, ls[0][1])) + '.';
    return lead + ls.map(([m, l]) => tr('For {name}, {body}.', { name: m.name, body: ledBody(c, l) })).join(' ');
  }
  /* a ledger that disagrees with the engine: said once, with neither count printed */
  const ledgerCaution = c => (Array.isArray(c.data.ledgerWarnings) ? c.data.ledgerWarnings.length > 0 : !!c.data.ledgerWarnings) ? tr('Caution: the datasheet and the analysis disagree about which rows were analysed, so check the counts of units before relying on them.') : '';
  const usedSentence = c => {
    if (c.nest) return '';   /* nestLine already states exact holders analysed and sub-units planned/measured; never add missing sub-units to holder counts */
    if (c.ledgerOn && !ledPlain(c)) { const L = ledUsedSentence(c); if (L) return L; }
    if (c.within && c.leftMissing > 0) {
      const all = c.units + c.leftMissing, om = c.leftMissing, ou = om === 1 ? c.one : c.many, was = om === 1 ? tr('was') : tr('were');
      if (c.k === 2) return tr('{all} {many} entered the study. {used} had complete pairs and {om} {was} excluded because a reading was missing.', { all, many: c.many, used: c.units, om: word(om), was });
      return tr('{used} of {all} {many} had complete readings across all {k} {groups}. {om} {ou} {was} excluded because at least one reading was missing.', { used: c.units, all, many: c.many, k: c.k, groups: c.fMany, om, ou, was });
    }
    if (c.leftMissing > 0) {
      const all = c.units + c.leftMissing, om = c.leftMissing, ou = om === 1 ? c.one : c.many, was = om === 1 ? tr('was') : tr('were');
      return tr('{used} of {all} {many} were used; {om} {ou} {was} excluded because a value was missing.', { used: c.units, all, many: c.many, om, ou, was });
    }
    return c.plan.rate && !c.nest && !c.missing ? tr('All {n} rates were used.', { n: c.total })
      : c.missing ? tr('{used} of {all} values were used; the others are described in the supplementary information.', { used: c.total, all: c.total + c.missing })
      : tr('All {n} values were used.', { n: c.total });
  };

  /* ---------------- the report ---------------- */
  function planSection(c) {
    const s = c.sealed;
    const day = s ? planDay(s.at) : '';
    const p = timingUnknown(c) ? (day ? tr('Plan saved on {date}.', { date: day }) : tr('Plan saved.')) + ' ' + tr('Timing relative to data entry is unknown.')
      : afterData(c) ? (day ? tr('Plan written on {date}', { date: day }) : tr('Plan written')) + '.'
      : tr('Sealed on {at}, before the data. The plan named the measures and the test used here, so the analysis was fixed in advance.', { at: s.at });   /* drawn only with a sealed plan (planOf) */
    return { id: 'plan', heading: tr('Plan'), paragraphs: [p] };
  }
  /* no sealed plan, no Plan section: the report starts with Methods (Daniel, 5 Dec 2026: "If no sealed plan exists, remove the Plan text completely and start directly with Methods") */
  const planOf = c => (c.sealed ? [planSection(c)] : []);
  /* the user's own background and aims from the plan, word for word, before the Plan section; none written, no section */
  function storySection(c) {
    const ps = [];
    if (c.plan.background) ps.push(String(c.plan.background));
    if (c.plan.aims) ps.push(tr('Aims') + ': ' + String(c.plan.aims));
    return ps.length ? [{ id: 'story', heading: c.plan.background ? tr('Background and aims') : tr('Aims'), paragraphs: ps }] : [];
  }
  /* the planned number of units per group, in the Result page's words (planned-n.js line); '' when the sealed plan names none */
  function plannedLine(c) {
    const v = c.sealed && c.sealed.plannedN, n = Number(v);
    if (!c.sealed || !/^\d+$/.test(String(v == null ? '' : v).trim()) || n < 1 || !c.ns.length) return '';
    const units = n === 1 ? c.one : c.many, how = c.plan.sizingSentence ? ' ' + String(c.plan.sizingSentence) : '';   /* the plan's sizing sentence once, beside the planned N (L5c) */
    if (c.ns.every(x => x === n)) return tr('As planned: {n} {units} per group.', { n, units }) + how;
    return tr('Planned {n} {units} per group; counted in the analysis: {per}.', { n, units, per: c.groups.map((g, i) => g + ' ' + c.ns[i]).join(', ') }) + how;
  }
  /* nested data, said once in plain words: what was counted and why (n follows the design) */
  const nestLine = c => (c.nest.gaps ? [tr('Of the {planned} {inside} in {e} {many}, {rows} had a value. Each {one} gave one value, the mean of the {inside} present in it ({one} means of {inside} present), every {one} weighted the same; so the {one} is the experimental unit and n is the number of {many}.',
    { planned: c.nest.gaps.planned, e: c.nest.gaps.entered, rows: c.nest.gaps.analysed, inside: c.nest.many, many: c.many, one: c.one })].concat(gapNotes(c)).join(' ')
    : c.nest.within ? tr('The {rows} {inside} shared {n} {many}. Each {one} gave one value under each condition, the mean of its {inside}, every {one} weighted the same; so the {one} is the experimental unit and n is the number of {many}.',
      { rows: c.nest.rows, inside: c.nest.many, n: c.nest.holders, many: c.many, one: c.one })   /* paired or repeated on holder means (job dead-paths, 6 Dec 2026) */
    : tr('The {rows} {inside} shared {n} {many}. Each {one} gave one value, the mean of its {inside}, every {one} weighted the same; so the {one} is the experimental unit and n is the number of {many}.',
      { rows: c.nest.rows, inside: c.nest.many, n: c.nest.holders, many: c.many, one: c.one }));
  /* Q191 option A (tally/QUESTIONS.md, 5 Dec 2026): a {one} dropped (none left) and the new n; a {one} resting on few; the warning when the
     share missing differs between groups by 20 points or more, or the {many} differ more than 3 times in how many were analysed */
  function gapNotes(c, g) {
    const G = g || c.nest.gaps, out = [], nm = x => tr('{c} ({g})', { c: x.name, g: x.group });
    if (G.dropped.length) out.push(tr('{list} had no {one} with a value and {was} left out, so n is {n} {many}.', { list: list(G.dropped.map(nm)), one: c.nest.one, was: G.dropped.length === 1 ? tr('was') : tr('were'), n: G.n, many: c.many }));
    for (const x of G.small) out.push(x.analysed === 1 ? tr('{c} rests on 1 {one}.', { c: nm(x), one: c.nest.one }) : tr('{c} rests on {k} {inside}, fewer than half the largest {cage}.', { c: nm(x), k: x.analysed, inside: c.nest.many, cage: c.one }));
    const why = [G.warn.missing ? tr('the share of {inside} missing differs between the groups ({list})', { inside: c.nest.many, list: G.warn.missing.map(q => q.name + ' ' + q.pct + '%').join(', ') }) : '',
      G.warn.sizes ? tr('the {many} differ more than 3 times in how many {inside} were analysed ({a} to {b})', { many: c.many, inside: c.nest.many, a: G.warn.sizes[0], b: G.warn.sizes[1] }) : ''].filter(Boolean);
    if (why.length) out.push(cap(tr('{why}, so the result may be biased, and a mixed model could be preferable.', { why: why.join(tr(', and ')) })));
    return out;
  }
  /* the {inside} planned and analysed per group, then each {one} with one missing and why */
  const gapLine = c => (c.nest.gaps.by ? c.nest.gaps.by.map(G => G.measure + ': ' + gapOne(c, G)).join(' ') : gapOne(c, c.nest.gaps));
  const gapOne = (c, G) => {
    return [G.groups.map(q => tr('{g}: {a} of {p} {inside} analysed, in {k} {many}', { g: q.name, a: q.analysed, p: q.planned, inside: c.nest.many, k: q.cages, many: c.many })).join('; ') + '.',
      G.cages.map(x => tr('{c} ({g}): {a} of {p}; {why}', { c: x.name, g: x.group, a: x.analysed, p: x.planned, why: x.why.join(', ') })).join('. ') + '.'].concat(gapNotes(c, G)).join(' '); };
  /* Methods ends with the test and the software, so it reads as one paragraph: subject, design, measures, test, software
     (job figure-words, 5 Dec 2026; Daniel: "the methods written there is bad and not a coherent paragraph") */
  const NAMED = /^(Welch|Student|Mann|Kruskal|Wilcoxon|Friedman|Fisher|McNemar|Cochran|Pearson|Spearman|Cox|Kaplan|Bland|Cohen|Holm|Tukey|Dunnett|Shapiro|Levene|Mardia|Box|Bartlett|Yuen|Kolmogorov|Moses|Wald|Brunner|Scheffe|Tamhane|REGWQ|Duncan|Hochberg|Nemenyi|Latin|Lenth|Plackett|Kendall|Poisson|Firth|Hodges|Brown|Games|Dunn|Williams|Shirley|Hsu|ANOVA|ANCOVA)\b/;
  function testLine(c) {
    /* the planned test's own name (registry), or the family's shorter one for the same test ("Cox model with three factors"), never the pairs' test (Dunn's) */
    const reg = testName(c.test) ? tr(testName(c.test)).replace(/:.*$/, '').replace(/ \((?:hazard|rate|odds|cumulative)[^)]*\)$/, '') : '', first = t => String(t || '').split(/[\s-]/)[0].toLowerCase();
    /* reportDoc.methodSentence: the whole sentence, for a family whose result is not an analysis of a measurement (families/mixture.js: a design of runs; job stats-g3-s3) */
    if (docOf(c.test) && docOf(c.test).methodSentence) { const ms0 = docOf(c.test).methodSentence(c, KIT, (c.data.software || {}).tally || ''); if (ms0) return ms0; }
    const dn = docOf(c.test) && docOf(c.test).methodName ? docOf(c.test).methodName(c, KIT) : '';   /* reportDoc.methodName: the family's own name of the method in that sentence */
    const wdn = !dn && words(c.test, c.k).methodName ? words(c.test, c.k).methodName(c, KIT) : '';
    const name = dn || wdn || (c.testName && reg && first(c.testName) === first(reg) && c.testName.length <= reg.length ? c.testName : reg || '');
    if (!name || !c.measures.length) return '';
    const s = c.data.software || {}, low = NAMED.test(name) || /^.[A-Z]/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
    /* "with Welch's t-test", "with the Kruskal-Wallis test", "with a proportional-odds model", "with two-way ANOVA" */
    const kind = /\b(test|model|analysis|regression|curve)\b/.test(low) && !/'s\b|s'$/.test(low.split(/\s/)[0]);   /* "Moses' test" as "Yuen's test": no article (job stats-g2-s1) */
    /* a family's name that brings its own article ("a Tweedie generalised linear model", families/models.js) is kept as it is (job stats-g8-s1) */
    const test = !kind || /^(a|an|the) /.test(low) ? low : low !== name || !NAMED.test(name) ? (/^[aeiou]/i.test(low) && !/^(one\b|one-|uni|eu)/i.test(low) ? tr('an') : tr('a')) + ' ' + low : tr('the') + ' ' + low;
    /* tests of two measures on each unit (correlation, agreement): the analysis, not one measure, is named */
    if (/^(pearson|spearman|blandaltman|kappa|wkappa|mardia|box_m)$/.test(String(c.test))) return s.tally ? tr('The analysis used {test} in Tally {t}.', { test, t: s.tally }) : tr('The analysis used {test} in Tally.', { test });
    const ms = list(c.measures.map(m => (m === c.measures[0] ? cap(inText(m)) : inText(m))));
    return s.tally ? tr('{m} {was} analysed with {test} in Tally {t}.', { m: ms, was: c.measures.length > 1 ? tr('were') : tr('was'), test, t: s.tally })
      : tr('{m} {was} analysed with {test} in Tally.', { m: ms, was: c.measures.length > 1 ? tr('were') : tr('was'), test });
  }
  /* one rate per unit (handover.js rateRun; job report-routes, 6 Dec 2026): how many readings gave how many rates, those left out, and the log
     scale read as a percentage; the Result page's own sentences (result.js) */
  function rateLine(c) {
    const q = c.plan.rate; if (!q) return '';
    return [tr('{r} readings over time gave {n} rates, one per {one}: the slope of a straight line through its readings.', { r: q.readings, n: q.units, one: c.nest ? c.nest.one : c.one }),
      q.dropped ? trn(q.dropped, '{n} {one} left out: fewer than 2 distinct times.', '{n} {many} left out: fewer than 2 distinct times.', { one: c.nest ? c.nest.one : c.one, many: c.nest ? c.nest.many : c.many }) : '',
      q.log ? tr('The slopes are of log values: a rate b is a change of 100(e^b − 1)% per {t}.', { t: q.time }) : ''].filter(Boolean).join(' ');
  }
  /* a log rate: each difference of log slopes as a relative percentage change per time unit with its 95% CI, as the Result page says it */
  function ratePctLine(c) {
    const q = c.plan.rate, S = root.TallySeveral || (typeof require === 'function' ? (() => { try { return require('./several.js'); } catch { return null; } })() : null);
    if (!q || !q.log || !S || !S.ratePairs || !c.measures.length) return '';
    const items = S.ratePairs(R(c, c.measures[0]).primary.result);
    return items.length ? items.map(e => S.rateWords(e, q.time, tr)).join('; ') + '.' : '';
  }
  function methodsSection(c) {
    const pl = c.plan;
    const who = c.who;
    const miss0 = (c.measures[0] && R(c, c.measures[0]) && R(c, c.measures[0]).input && Array.isArray(R(c, c.measures[0]).input.missing)) ? R(c, c.measures[0]).input.missing : [];
    const missMap = new Map(miss0.map(x => [x.name, x.count || 0]));
    let enteredNs = c.groups.map((g, gi) => (c.ns[gi] || 0) + (missMap.get(g) || 0));
    let hasMissingGroupDiff = !c.within && !c.nest && c.missing > 0 && enteredNs.some((v, gi) => v !== c.ns[gi]);
    /* with the ledger: the units entered in each group, and "studied (6 A and 6 B)" whenever any outcome lost a unit and the groups add up to the units entered */
    const led0 = c.ledgerOn && !ledPlain(c) ? ledOf(c, c.measures[0]) : null;
    if (led0) {
      const pg = c.groups.map(g => (led0.perGroup || []).find(q => q.name === g));
      enteredNs = pg.every(Boolean) ? pg.map(q => q.entered) : [];
      hasMissingGroupDiff = !c.within && enteredNs.length === c.groups.length && enteredNs.reduce((a, b) => a + b, 0) === led0.entered && c.measures.some(m => ledOf(c, m).omitted.total > 0);
    }
    const enteredByGroup = list(c.groups.map((g, gi) => tr('{n} {g}', { n: enteredNs[gi], g })));
    const vars = { n: led0 ? led0.entered : c.within || c.nest ? c.units : c.total + c.missing, who, latin: pl.latin ? I(pl.latin) : '', ids: c.data.ids || '', per: range(c.nsAll), on: c.on, k: c.k, many: c.fMany, groups: list(c.groups), byGroup: enteredByGroup };
    /* a family with its own report (reportDoc) may word the first sentence of Methods and the sentence on the values used itself */
    const own = words(c.test, c.k), doc = docOf(c.test);
    /* one rate per unit with some left out: those entered and those analysed said apart, never mixed in one count (job report-routes) */
    const ent = c.plan.rate && !c.nest && Number.isFinite(c.data.entered) && c.data.entered !== c.total ? c.data.entered : null;
    const first = ent !== null ? rich(c.data.ids ? '{e} {who} ({ids}) were entered; {n} were analysed, {per} {on} each of {k} {many}: {groups}.' : '{e} {who} were entered; {n} were analysed, {per} {on} each of {k} {many}: {groups}.', Object.assign({}, vars, { e: ent, n: c.total }))
      : doc && doc.methodsFirst ? doc.methodsFirst(c, KIT) : own && own.methodsFirst ? own.methodsFirst(c, KIT)
      : hasMissingGroupDiff ? rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied ({byGroup}).' : pl.latin ? '{n} {who} ({latin}) were studied ({byGroup}).' : c.data.ids ? '{n} {who} ({ids}) were studied ({byGroup}).' : '{n} {who} were studied ({byGroup}).', vars)
      : rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied, {per} {on} each of {k} {many}: {groups}.'
      : pl.latin ? '{n} {who} ({latin}) were studied, {per} {on} each of {k} {many}: {groups}.'
        : c.data.ids ? '{n} {who} ({ids}) were studied, {per} {on} each of {k} {many}: {groups}.' : '{n} {who} were studied, {per} {on} each of {k} {many}: {groups}.', vars);
    const unitS = doc && doc.unitSentence ? doc.unitSentence(c, KIT) : c.nest ? nestLine(c) : c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept })
      : c.within ? ''
      : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
    const calc = c.measures.filter(m => m.calc).map(m => tr('{name} is {calc}.', { name: withUnit(m), calc: m.calc }));
    /* a test only ever picked from the list (families/blocks.js listOnly) is never set against Tally's choice (fix round 1 of job stats-g3-s1) */
    const lo = !!(fams() && fams().of(c.test) && fams().of(c.test).listOnly), again = runsLine(c.data.runs), picked = lo ? '' : pickedLine(c.data.tallysChoice);
    const dupIds = Array.isArray(c.data.duplicateIds) && c.data.duplicateIds.length
      ? c.data.duplicateIds
      : (c.measures[0] && R(c, c.measures[0]) && Array.isArray(R(c, c.measures[0]).notes)
        ? R(c, c.measures[0]).notes.filter(x => x && x.code === 'duplicate_ids' && Array.isArray(x.value)).flatMap(x => x.value)
        : []);
    const dupLine = dupIds.length
      ? tr('Caution: duplicate subject IDs appear in the datasheet ({list}). Rows were analysed as separate pairs; verify that repeated IDs are not multiple readings of the same unit.', { list: dupIds.slice(0, 8).map(d => String(d.id) + ' (x' + d.count + ')').join(', ') })
      : '';
    return { id: 'methods', heading: tr('Methods'), paragraphs: [merge([...first, ' ' + [rateLine(c), unitS, ...calc, doc && doc.usedSentence ? doc.usedSentence(c, KIT) : usedSentence(c), ledgerCaution(c), plannedLine(c), dupLine].filter(Boolean).join(' ')])].concat(picked ? [picked] : []).concat(!lo && c.data.tallysChoice && c.data.tallysChoice.note ? [String(c.data.tallysChoice.note)] : []).concat(again ? [again] : []) };
  }

  /* ---------------- every run of the test, in order (job run-again-b, 28 Nov 2026) ----------------
     data.runs: [{ at (ISO time), test (id), name (the test and its options in words, as planned), alpha, control, pairs,
     p, shown, dataSha, reason }], oldest first, the last one the reported run; written by result.js at each run and
     never overwritten. One run, or none: nothing is said. Two or more: one plain line (Daniel, 28 Nov 2026: "When a
     result is run again or the test changed, the report says so in one line; the full list stays in the project"). */
  /* a run's test in a few words: the name its family file gives the test (families/registry.js) */
  const testName = id => { const R = fams(); return R ? R.testName(id) : null; };
  const runList = runs => (Array.isArray(runs) ? runs.filter(r => r && typeof r === 'object' && typeof r.test === 'string' && r.test) : []);
  const runKey = r => [r.test, r.control || '', r.alpha == null ? '' : r.alpha, r.pairs == null ? '' : r.pairs].join('|');
  const runShort = r => (testName(r.test) ? tr(testName(r.test)) : String(r.name || r.test));
  function runWhen(at) {
    const d = /^\d{4}-\d\d-\d\d/.test(String(at)) ? new Date(at) : null;
    if (!d || Number.isNaN(d.getTime())) return NK();
    return tr('{date}, {time}', { date: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), time: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }) });
  }
  const runReason = r => { const t = typeof r.reason === 'string' ? r.reason.trim() : ''; return t ? ' ' + tr('Reason given: {r}', { r: t }) + (/[.!?]$/.test(t) ? '' : '.') : ''; };
  function runsLine(runs) {
    const rs = runList(runs);
    if (rs.length < 2) return '';
    const first = rs[0], last = rs[rs.length - 1];
    const changes = rs.filter((r, i) => i && runKey(r) !== runKey(rs[i - 1]));
    if (!changes.length) return tr('{t} was run {n} times, first on {a} and last on {b}. The result reported is the last run.', { t: runShort(last), n: rs.length, a: runWhen(first.at), b: runWhen(last.at) }) + runReason(last);
    /* each test in turn, with the time it was first run; the same test with other options (level, comparisons) would
       read alike by its short name, so the full wording is given then */
    const steps = [first, ...changes], to = steps[steps.length - 1];
    const full = steps.some((r, i) => i && runShort(r) === runShort(steps[i - 1])), nm = r => (full ? String(r.name || runShort(r)) : runShort(r));
    const step = r => tr('{t} ({when})', { t: nm(r), when: runWhen(r.at) });
    if (changes.length > 4) return tr('The test was changed {c} times after a result had been seen: first {t1}, last {t2}.', { c: changes.length, t1: step(first), t2: step(to) }) + runReason(to);
    return tr('The test was changed after a result had been seen: first {t1}.', { t1: [step(first), ...changes.map(r => tr('then {t}', { t: step(r) }))].join(', ') }) + runReason(to);
  }
  /* the test was picked from the list of all tests and is not Tally's choice: one plain line (TS-P-3), no more */
  function pickedLine(tc) {
    if (!tc || typeof tc !== 'object') return '';
    const n = tc.id && testName(tc.id) ? tr(testName(tc.id)) : String(tc.name || '');
    return n ? tr('The test was picked from the list of all tests. The list put {t} first for these answers.', { t: n }) : tr('The test was picked from the list of all tests. No test came first for these answers.');
  }
  /* the full list, for the project's own page (the Result page, All the details): one row per run, oldest first */
  function runsTable(runs) {
    const rs = runList(runs);
    if (rs.length < 2) return null;
    const why = rs.some(r => typeof r.reason === 'string' && r.reason.trim());
    const fp = h => (typeof h === 'string' && h ? h.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ') : NK());
    return {
      heading: tr('Every run'),
      columns: [tr('Run'), tr('When'), tr('Test'), tr('Significance level'), tr('P value'), tr('Data fingerprint')].concat(why ? [tr('Reason')] : []),
      rows: rs.map((r, i) => [String(i + 1), runWhen(r.at), String(r.name || runShort(r)), Number.isFinite(r.alpha) ? String(r.alpha) : NK(), typeof r.shown === 'string' && r.shown ? r.shown : fmtP(r.p), fp(r.dataSha)]
        .concat(why ? [typeof r.reason === 'string' ? r.reason.trim() : ''] : [])),
    };
  }
  const withDiffUnit = m => (m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit === '%' ? tr('percentage points') : m.unit }) : m.name);
  const diffCI = (m, q) => tr('{mean} ({lo} to {hi})', { mean: fixed(q.diff, dp(m)), lo: fixed(q.ci[0], dp(m)), hi: fixed(q.ci[1], dp(m)) });
  /* the rank test over all the groups, in the Result page's form ("Kruskal-Wallis test: H(2) = 10.77, P = 0.0046."): the family's */
  const overall = c => words(c.test, c.k).overall(c, KIT);
  function resultsSection(c) {
    const ms = c.measures;
    const t1 = {
      /* headers wrap (Daniel, 5 Dec 2026: "silk productivity, percent, then wrap the text, put the mean and 95% CI part underneath it"):
         a line break in a header, kept on screen, Print and Word; Copy writes it as a space */
      columns: [cap(c.fOne), cap(c.many), ...ms.map(m => (c.meanName ? tr('{name}\n{what} (95% CI)', { name: withUnit(m), what: c.meanName }) : tr('{name}\nmean (95% CI)', { name: withUnit(m) })))],
      rows: c.groups.map((g, gi) => [g, String(c.ns[gi]), ...ms.map(m => { const x = means(c, m)[gi]; return tr('{mean} ({lo} to {hi})', { mean: fixed(x.mean, dp(m)), lo: fixed(x.ci[0], dp(m)), hi: fixed(x.ci[1], dp(m)) }); })]),
    };
    /* a rank test: the medians, as the Result page shows them (no mean is reported for a rank test) */
    if (c.rank) {
      t1.columns = [cap(c.fOne), cap(c.many), ...ms.map(m => tr('{name}\nmedian', { name: withUnit(m) }))];
      t1.rows = c.groups.map((g, gi) => [g, String(c.ns[gi]), ...ms.map(m => fixed(R(c, m).primary.result.groups[gi].median, dp(m)))]);
    }
    /* outcomes with their own n per group: each outcome gets its own n beside its numbers (never the first outcome's n for all) */
    if (c.ledgerOn && ms.length > 1) {
      const nsBy = ms.map(m => outNs(c, m));
      if (differ(nsBy)) {
        const head = t1.columns.slice(), rows = t1.rows;
        t1.columns = [head[0], ...ms.flatMap((m, i) => [tr('{name}\nn', { name: m.name }), head[2 + i]])];
        t1.rows = rows.map((r, gi) => [r[0], ...ms.flatMap((m, i) => [String(nsBy[i][gi]), r[2 + i]])]);
      }
    }
    const ref = ms.length ? pairs(R(c, ms[0]).primary, c.groups, c.test) || [] : [];
    const byKey = ms.map(m => pairs(R(c, m).primary, c.groups, c.test) || []);
    /* Table 2 (report-figures, 5 Dec 2026; Daniel: "I don't see effect sizes in the comparisons ... effect sizes always go in when they're there"):
       each pair's difference (a ratio on logs) with its 95% CI, Hedges' g with its 95% CI (the engine's, Q190) and P, one block of rows
       per measure under its name and unit (units once, in the header row of the block). A rank test keeps Tables 2 and 3 below. */
    const log = /^log(?!rank|isticgrowth)/.test(c.test || ''), gOf = x => (x && x.g && Array.isArray(x.g.ci) ? tr('{mean} ({lo} to {hi})', { mean: fixed(x.g.estimate, 2), lo: fixed(x.g.ci[0], 2), hi: fixed(x.g.ci[1], 2) }) : x && x.g ? fixed(x.g.estimate, 2) : NK());
    const estOf = (m, x) => (!x ? NK() : log ? (x.ratio && Array.isArray(x.ratio.ci) ? tr('{mean} ({lo} to {hi})', { mean: fixed(x.ratio.estimate, 2), lo: fixed(x.ratio.ci[0], 2), hi: fixed(x.ratio.ci[1], 2) }) : NK()) : x.ci ? diffCI(m, x) : Number.isFinite(x.diff) ? fixed(x.diff, dp(m)) : NK());
    const t2 = c.rank ? {
      columns: [tr("{test},\npair of {many}", { test: c.testName, many: c.fMany }), ...ms.map(m => rich('{name}\n{P}', { name: m.name, P }))],
      rows: ref.map(q => [pairName(c, q), ...byKey.map(list => { const x = list.find(y => y.i === q.i && y.j === q.j); return x ? fmtC(x) : NK(); })]),
    } : (() => {
      /* a column only where the family gives its numbers (a repeated-measures test gives no Hedges' g for its pairs: no column of "not known") */
      const all = byKey.flat(), hasG = all.some(x => x && x.g), hasEst = all.some(x => x && (log ? x.ratio : Number.isFinite(x.diff)));
      const keep = [true, hasEst, hasG, true], rows = [], groups = [];
      /* one measure: no row of its own; its unit goes in the Difference header ("Difference (g)") */
      const one = ms.length === 1, du = one && !log && ms[0].unit ? (ms[0].unit === '%' ? tr('percentage points') : ms[0].unit) : '';
      ms.forEach((m, mi) => {
        if (!one) { groups.push(rows.length); rows.push([log ? m.name : withDiffUnit(m), '', '', ''].filter((v, i) => keep[i])); }
        for (const q of ref) {
          const x = byKey[mi].find(y => y.i === q.i && y.j === q.j);
          rows.push([tr(log ? '{b} over {a}' : '{b} minus {a}', { b: c.groups[q.j], a: c.groups[q.i] }), estOf(m, x), gOf(x), x ? fmtC(x) : NK()].filter((v, i) => keep[i]));
        }
      });
      return { columns: [tr("{test},\npair of {many}", { test: c.testName, many: c.fMany }), log ? tr('Ratio\n(95% CI)') : du ? tr('Difference ({unit})\n(95% CI)', { unit: du }) : tr('Difference\n(95% CI)'), c.gName ? tr('{name}\n(95% CI)', { name: c.gName }) : log ? tr("Hedges' g on logs\n(95% CI)") : tr("Hedges' g\n(95% CI)"), rich('{P}', { P })].filter((v, i) => keep[i]), rows, groups, has: { g: hasG, est: hasEst } };
    })();
    const t2has = t2.has || {}; delete t2.has;
    /* the effect size of every comparison, always (Daniel, 28 Nov 2026): for a rank test the typical difference with
       its 95% CI, the engine's own, as the Result page shows it (the later group against the earlier one). Tests on means
       give theirs in Table 2 (above; until 5 Dec 2026 they were only in the supplementary information, to keep the round 20
       one-page layout of two tables, picture S-1p). */
    const t3 = {
      columns: [tr('Pair of {many}', { many: c.fMany }), ...ms.map((m, mi) => tr(byKey[mi].some(x => x && !x.ci && x.shortCi) ? '{name}\ntypical difference (CI)' : '{name}\ntypical difference (95% CI)', { name: withDiffUnit(m) }))],
      rows: ref.map(q => [tr('{b} against {a}', { b: c.groups[q.j], a: c.groups[q.i] }), ...byKey.map((list, mi) => {
        const x = list.find(y => y.i === q.i && y.j === q.j);
        if (!x) return NK();
        if (x.ci) return diffCI(ms[mi], x);
        if (x.shortCi && Array.isArray(x.shortCi.ci) && Number.isFinite(x.diff)) {
          const lv = String(Math.round(x.shortCi.level * 10000) / 100);
          return tr('{mean} (approximate {lv}% CI {lo} to {hi})', { mean: fixed(x.diff, dp(ms[mi])), lv, lo: fixed(x.shortCi.ci[0], dp(ms[mi])), hi: fixed(x.shortCi.ci[1], dp(ms[mi])) });
        }
        return Number.isFinite(x.diff) ? fixed(x.diff, dp(ms[mi])) : NK();
      })]),
    };
    const multi = c.k > 2;
    const words = merge(ms.flatMap((m, mi) => (mi ? [' '] : []).concat(findings(c, m, true))));
    const holm = !multi ? [] : c.control ? rich('{P} values are Holm-adjusted for the {n} comparisons against {c}.', { P, n: word(ref.length), c: c.control })
      : rich("{P} values are Holm-adjusted for the {n} pairs.", { P, n: word(ref.length) });
    const whole = (c.rank || c.k > 2) ? overall(c) : [];
    /* said once: the interval of each typical difference is for that pair alone, while its P is adjusted for all the pairs */
    /* also for tests on means since 5 Dec 2026 (science review): Table 2 and the sentences give each pair's 95% CI beside its Holm-adjusted P */
    const alone = multi && (c.rank || t2has.est) ? [' ', ...rich('The 95% CIs are for each pair alone and are not adjusted; the {P} values are.', { P })] : [];
    const own = familyWords(c.test, c.k);
    /* the effect sizes of every pair, clear or not, are in Table 2: said once (report-figures, 5 Dec 2026) */
    const inT2 = c.rank || !ref.length ? [] : t2has.g && t2has.est ? [' ', c.gName ? tr(log ? 'The ratio and {name} of every pair, each with its 95% CI, are in Table 2.' : 'The difference and {name} of every pair, each with its 95% CI, are in Table 2.', { name: c.gName })
      : tr(log ? "The ratio and Hedges' g of every pair, each with its 95% CI, are in Table 2." : "The difference and Hedges' g of every pair, each with its 95% CI, are in Table 2.")]
      : t2has.est ? [' ', tr(log ? 'The ratio of every pair, with its 95% CI, is in Table 2.' : 'The difference of every pair, with its 95% CI, is in Table 2.')] : [];
    const para = own && own.resultsText ? merge(own.resultsText(c, KIT)) : merge([...words, ' ', ...whole, ...(whole.length && holm.length ? [' '] : []), ...holm, ...alone, ...(whole.length || holm.length || alone.length ? inT2 : inT2.slice(1)), ...(t2has.g && !c.rank ? [' ', c.gSd ? c.gSd : multi ? tr("Hedges' g uses the pooled SD of the two groups in each pair.") : tr("Hedges' g uses the pooled SD of the two groups compared.")] : [])]);
    return {
      id: 'results', heading: tr('Results'), tables: c.rank ? [t1, t2, t3] : [t1, t2],
      paragraphs: [para, tr('How the test was chosen, the checks and the methods are in the supplementary information.')],
      screenOnly: [1], // the last paragraph is shown on screen, not on the printed report (picture S-1p)
    };
  }
  function figureCaption(c) {
    const ms = c.measures, letters = 'ABCDEFGH';
    const which = ms.length > 1 ? list(ms.map((m, i) => tr('{name} ({L})', { name: i ? inText(m) : m.name, L: letters[i] }))) : (ms[0] ? ms[0].name : '');
    const who = c.who;
    const defs = ms.filter(m => m.define).map(m => tr('{name} is {define}.', { name: m.name, define: m.define }));
    const dot = c.nest ? tr('Each dot is one {one}, the mean of its {inside}', { one: c.one, inside: c.nest.many }) : c.alone ? tr('Each dot is one {one}, {kept} alone', { one: c.one, kept: c.kept }) : tr('Each dot is one {one}', { one: c.one });
    const nsBy = c.ledgerOn && ms.length > 1 ? ms.map(m => outNs(c, m)) : null;
    const nOf = ns => (Math.min(...ns) === Math.max(...ns) ? tr('n = {n} {many} per {f}', { n: ns[0], many: c.many, f: c.fOne }) : tr('n = {r} {many} per {f}', { r: range(ns), many: c.many, f: c.fOne }));
    /* the panels' own n when they differ: "n = 5 to 6 ... in A, n = 2 to 6 ... in B" */
    const n = nsBy && differ(nsBy) ? nsBy.map((ns, i) => tr('{n} in {L}', { n: nOf(ns), L: letters[i] })).join('; ') : nOf(c.ns);
    const own = words(c.test, c.k);
    const caption = own && own.figureCaption ? merge([own.figureCaption(c, KIT)]) : merge([
      tr('{which} of {who} on {k} {many}.', { which, who, k: word(c.k), many: c.fMany }) + ' ' + defs.join(' ') + (defs.length ? ' ' : '') +
      tr('{dot} ({n}).', { dot, n }) + ' ' + (c.rank ? tr('Line in the box: median. Box: quartiles. Whiskers: the furthest values within 1.5 times the height of the box.') : tr('Bracket: mean and 95% CI.')) + ' ',
      /* the brackets above are the figure code's Welch's t-test for each pair: drawn, and said, only when that is the test */
      ...(c.rank || c.control || !c.worded ? [] : c.k > 2 ? rich("Brackets above: {test} for each pair of {many}, Holm-adjusted {P}.", { test: c.testName, many: c.fMany, P })
        : rich('Bracket above: {test}, {P}.', { test: c.testName, P })),
    ]);
    return { label: tr('Figure 1.'), caption };
  }
  /* the person's name (plan.author, set in Tally: report-page.js authorOf), one line under the title; none when not set */
  function report(plan, results, data) {
    const r = reportOf(plan, results, data), who = plan && typeof plan.author === 'string' ? plan.author.trim() : '';
    /* l6h (10 Dec 2026): the plan's sizing sentence (sizingLine, with its convention clause) once in Methods, also where a family
       writes its own Methods (correlation, Spearman, ...) or no planned N per group is named; plannedLine carries it otherwise */
    const sz = plan && plan.sizingSentence ? String(plan.sizingSentence) : '', m = sz && (r.sections || []).find(s => s && s.id === 'methods');
    if (m && !text(r.sections).includes(sz)) m.paragraphs = (m.paragraphs || []).concat([sz]);
    return who ? Object.assign(r, { author: who }) : r;
  }
  /* species names (polish, 5 Dec 2026; rule and sources: docs/jobs/polish-2026-12-05/NOTES.md): in each unit that may be
     read alone (Methods, Results, the figure legend) the Latin name is in full and italic at its first mention, shortened
     after ("B. mori"); a legend that names the subjects without it gets it there ("of silkworm larvae (Bombyx mori)") */
  const speciesOf = () => root.TallySpecies || (typeof require === 'function' ? (() => { try { return require('./species.js'); } catch { return null; } })() : null);
  const runText = r => (typeof r === 'string' ? r : r && typeof r === 'object' ? String(r.text != null ? r.text : typeof r.italic === 'string' ? r.italic : '') : '');
  const isIt = r => !!(r && typeof r === 'object' && (r.italic === true || typeof r.italic === 'string'));
  /* a legend (a string or runs, plain or as the Figures page gives them): the Latin name after the first naming of the
     subjects, then the unit's rule; one that names no subjects is left as it is */
  function legend(caption, sp) {
    const S = speciesOf(), latin = sp && typeof sp.latin === 'string' ? sp.latin.trim() : '', who = sp && typeof sp.who === 'string' ? sp.who.trim() : '';
    if (!S || !latin || caption == null) return caption;
    const cap = Array.isArray(caption) ? caption.slice() : [String(caption)], names = [latin];
    const has = () => cap.some(r => isIt(r) && runText(r).trim() === latin);
    if (!has() && who) {
      /* only where the legend names what was studied ("of silkworm larvae"), never inside a count ("n = 6 larvae per diet") */
      const at = cap.findIndex(r => !isIt(r) && runText(r).includes('of ' + who));
      if (at >= 0) {
        const r = cap[at], t = runText(r), k = t.indexOf('of ' + who) + 3 + who.length, like = x => (typeof r === 'string' ? x : Object.assign({}, r, { text: x }));
        const tail = t.slice(k), joined = /^ \(/.test(tail);   /* "of mice (n = 12 mice)" becomes "of mice (Mus musculus; n = 12 mice)": one bracket, not two side by side */
        cap.splice(at, 1, like(t.slice(0, k) + ' ('), Object.assign(typeof r === 'string' ? {} : Object.assign({}, r), { text: latin, italic: true }), like(joined ? '; ' + tail.slice(2) : ')' + tail));
      }
    }
    return has() ? merge(S.apply(cap, names)) : caption;
  }
  function speciesPass(rep, c) {
    const S = speciesOf(), latin = c.plan && typeof c.plan.latin === 'string' ? c.plan.latin.trim() : '';
    if (!S || !latin) return rep;
    const names = [latin];
    const unitOf = list => { const u = S.unit(names); return list.map(p => (Array.isArray(p) ? merge(S.apply(p, names, u)) : p)); };
    for (const s of rep.sections || []) if ((s.id === 'methods' || s.id === 'results') && Array.isArray(s.paragraphs)) s.paragraphs = unitOf(s.paragraphs);
    /* the report page lays the Figures page's own legends in the report too: it says the name in them the same way (report-page.js laid) */
    rep.species = { latin, who: String(c.who || '') };
    if (rep.figure && rep.figure.caption) rep.figure.caption = legend(rep.figure.caption, rep.species);
    return rep;
  }
  function reportOf(plan, results, data) {
    const c = context(plan, results, data);
    return severalPass(ratePass(wordsPass(speciesPass(reportBody(c), c), c), c), data);   /* a log rate's ratio after the sentence on the difference (science review) */
  }
  /* several results (several.js; job dead-paths, 6 Dec 2026): the table of every result by its own test and the line of the rule, at the end
     of Results, in the same words as the Result page; the Word file is made from these sections */
  /* a log rate: the relative percentage change closes the first paragraph of Results (ratePctLine) */
  function ratePass(rep, c) {
    const line = c && c.worded ? ratePctLine(c) : '', res = (rep.sections || []).find(s => s.id === 'results');
    if (line && res && Array.isArray(res.paragraphs) && res.paragraphs.length) { const p = res.paragraphs[0]; res.paragraphs[0] = Array.isArray(p) ? merge(p.concat(' ' + line)) : String(p) + ' ' + line; }
    return rep;
  }
  function severalPass(rep, data) {
    const S = root.TallySeveral || (typeof require === 'function' ? (() => { try { return require('./several.js'); } catch { return null; } })() : null);
    const rec = data && data.several, res = (rep.sections || []).find(s => s.id === 'results');
    if (!S || !rec || !Array.isArray(rec.items) || !res) return rep;
    const w = S.words(rec, tr, p => fmtP(p));
    res.tables = (res.tables || []).concat([{ title: tr('Several results'), columns: w.columns, rows: w.rows }]);
    const at = Array.isArray(res.screenOnly) && res.screenOnly.length ? Math.min(...res.screenOnly) : (res.paragraphs || []).length;
    res.paragraphs = (res.paragraphs || []).slice(0, at).concat(w.lines.length ? [w.lines.join(' ')] : [], (res.paragraphs || []).slice(at));
    if (Array.isArray(res.screenOnly) && w.lines.length) res.screenOnly = res.screenOnly.map(i => i + 1);
    return rep;
  }
  /* the report's sentences (job figure-words, 5 Dec 2026): "P = < 0.001 (0.00042)" as "P < 0.001 (0.00042)" (registry.js P.bound);
     no sentence starts with a numeral (registry.js startWords); a derived comparison ("Fertiliser minus Control") explained once
     where it first appears, in the paragraph that names it or, when only a table names it, in the first paragraph of Results */
  function wordsPass(rep, c) {
    const F = fams(); if (!F || !F.startWords) return rep;
    /* Methods ends with the test and the software (testLine), whichever family wrote it */
    const meth = (rep.sections || []).find(s => s.id === 'methods'), tl = c && c.worded ? testLine(c) : '';
    if (meth && Array.isArray(meth.paragraphs) && meth.paragraphs.length && tl && !/ analysed with /.test(text(meth.paragraphs[0]))) {
      const p0 = meth.paragraphs[0]; meth.paragraphs[0] = Array.isArray(p0) ? merge(p0.concat(' ' + tl)) : String(p0) + ' ' + tl; }
    const sw = p => (Array.isArray(p) ? merge(F.startWords(boundAll(p), tr)) : typeof p === 'string' ? F.startWords(boundAll(p), tr) : p);
    for (const s of rep.sections || []) if ((s.id === 'methods' || s.id === 'results') && Array.isArray(s.paragraphs)) s.paragraphs = s.paragraphs.map(sw);
    if (rep.figure && rep.figure.caption && (typeof rep.figure.caption === 'string' || Array.isArray(rep.figure.caption))) rep.figure.caption = sw(rep.figure.caption);
    const res = (rep.sections || []).find(s => s.id === 'results');
    if (res && Array.isArray(res.paragraphs) && res.paragraphs.length) {
      let at = res.paragraphs.findIndex(p => F.minusNote(text(p), tr)), note = at >= 0 ? F.minusNote(text(res.paragraphs[at]), tr) : '';
      /* a paragraph that already says "mean difference, B minus A" needs no note on the table's rows */
      if (!note && c.test !== 'nemenyi' && !res.paragraphs.some(p => /(?:difference,\s[^.;:()]*? minus |(?:mean|median) change from |\d (?:higher|lower) under [^.;]*? than under |\bThe share with )/i.test(text(p)))) for (const t of res.tables || []) for (const r of t.rows || []) for (const cell of (Array.isArray(r) ? r : [])) if (!note) { note = F.minusNote(text(cell) + (c.rank ? ' (Hodges-Lehmann)' : ''), tr); at = 0; }
      if (note) { const p = res.paragraphs[at]; res.paragraphs[at] = Array.isArray(p) ? merge(p.concat(' ' + note)) : String(p) + ' ' + note; }
    }
    return rep;
  }
  /* ---------------- Human-readable time-course / daily growth Methods & Results (Daniel, 14 Dec 2026) ---------------- */
  function timeCourseMethods(c) {
    const tc = c.data && c.data.timeCourse;
    if (!tc) return null;
    const xLow = String(tc.xLabel || tr('timepoint')).toLowerCase();
    const xPl = xLow + 's';
    const k = tc.categories.length;
    const span = `${tc.categories[0]} to ${tc.categories[k - 1]}`;
    const grpPart = tc.grouped
      ? ' (' + span + '; ' + tc.series.map(s => `${s.name} n = ${s.nStart}`).join(', ') + ` at ${tc.categories[0]})`
      : ` (${span})`;
    const s1 = tr('{n} {who} were measured across {k} {xs}{grp}.', { n: cap(word(tc.activeRows)), who: c.who, k, xs: xPl, grp: grpPart });
    const s2 = tc.missingRows > 0
      ? tr('{c} had complete readings at every {x} and were included in the overall repeated-measures analysis ({m} had missing readings at later {xs}).', { c: cap(word(tc.completeRows)), x: xLow, m: tc.missingRows, xs: xPl })
      : tr('All {c} had complete readings at every {x}.', { c: tc.completeRows, x: xLow });
    const sw = c.data.software || {};
    const tallyVer = sw.tally ? `Tally ${sw.tally}` : 'Tally';
    const testDesc = c.test === 'friedman'
      ? tr('the Friedman test with Holm-adjusted Wilcoxon signed-rank tests')
      : c.test === 'logrmanova'
        ? tr('repeated-measures ANOVA on log values with Huynh-Feldt correction and Holm-adjusted paired t-tests')
        : tr('repeated-measures ANOVA with Huynh-Feldt correction and Holm-adjusted paired t-tests');
    const s3 = tr('Overall change in {m} across {xs} was analysed with {test} in {tally}.', { m: lowerFirst(tc.yName || (c.measures[0] && c.measures[0].name) || tr('measurement')), xs: xPl, test: testDesc, tally: tallyVer });
    const s4 = tc.grouped
      ? (tc.series.length === 2
          ? tr('Differences between {gs} at each {x} were compared with Welch\u2019s t-tests using all available readings at each {x}, with Holm adjustment across the {k} {xs}.', { gs: list(tc.series.map(s => s.name)), x: xLow, k, xs: xPl })
          : tr('Differences across {g} groups at each {x} were compared with Welch\u2019s ANOVA using all available readings at each {x}, with Holm adjustment across the {k} {xs}.', { g: tc.groupName || tr('the'), x: xLow, k, xs: xPl }))
      : '';
    const again = runsLine(c.data.runs);
    const body = [s1, s2, s3, s4, plannedLine(c)].filter(Boolean).join(' ');
    return { id: 'methods', heading: tr('Methods'), paragraphs: [body].concat(again ? [again] : []) };
  }

  function timeCourseResults(c) {
    const tc = c.data && c.data.timeCourse, m = c.measures[0];
    if (!tc || !m) return null;
    const pr = R(c, m).primary.result, t = pr && pr.test;
    const msMeans = means(c, m);
    const ps = pairs(R(c, m).primary, c.groups, c.test) || [];
    const k = tc.categories.length;
    const xLow = String(tc.xLabel || tr('timepoint')).toLowerCase();
    const xPl = xLow + 's';
    const d = dp(m);
    const uSp = m.unit ? (m.unit === '%' ? '%' : ' ' + m.unit) : '';
    const yCap = m.name, yLow = lowerFirst(m.name);
    const findPair = (i, j) => ps.find(q => (q.i === i && q.j === j) || (q.i === j && q.j === i)) || null;
    const diffDir = (i, j, q) => (!q ? NaN : q.i === i && q.j === j ? q.diff : -q.diff);
    const ciDir = (i, j, q) => (!q || !Array.isArray(q.ci) ? null : q.i === i && q.j === j ? q.ci : [-q.ci[1], -q.ci[0]]);

    /* Sentence 1: Overall repeated-measures finding + start-to-end trajectory */
    const overallStat = c.rank
      ? rich('Friedman test, χ²({df}) = {val}, {P} = {p}; Kendall\u2019s W = {w}', { df: t.df, val: fixed(t.value, 1), P, p: fmtT(t), w: fixed(pr.effect && pr.effect.estimate, 2) })
      : rich('repeated-measures ANOVA, F({d1}, {d2}) = {F}, {P} = {p}; partial η² = {eta}, 95% CI {elo} to {ehi}', {
          d1: fixed(t.df[0], 2), d2: fixed(t.df[1], 2), F: fixed(t.value, 1), P, p: fmtT(t),
          eta: fixed(pr.variance && pr.variance.partialEtaSquared, 2),
          elo: fixed(pr.variance && pr.variance.ci && pr.variance.ci[0], 2),
          ehi: fixed(pr.variance && pr.variance.ci && pr.variance.ci[1], 2),
        });
    const sigOverall = t && t.p < c.alpha;
    const m0 = msMeans[0], mLast = msMeans[k - 1];
    const startVal = c.rank ? `${fixed(pr.groups[0].median, d)}${uSp}` : `${fixed(m0.mean, d)}${uSp} (95% CI ${fixed(m0.ci[0], d)} to ${fixed(m0.ci[1], d)})`;
    const endVal = c.rank ? `${fixed(pr.groups[k - 1].median, d)}${uSp}` : `${fixed(mLast.mean, d)}${uSp} (95% CI ${fixed(mLast.ci[0], d)} to ${fixed(mLast.ci[1], d)})`;
    const firstLastQ = findPair(0, k - 1);
    const flDiff = diffDir(0, k - 1, firstLastQ), flCi = ciDir(0, k - 1, firstLastQ);
    const verb = !sigOverall ? tr('did not change significantly') : (Number.isFinite(flDiff) && flDiff > 0 ? tr('increased across') : Number.isFinite(flDiff) && flDiff < 0 ? tr('decreased across') : tr('changed across'));
    const moveVerb = Number.isFinite(flDiff) && flDiff > 0 ? tr('rising') : Number.isFinite(flDiff) && flDiff < 0 ? tr('falling') : tr('moving');
    const s1Parts = sigOverall
      ? rich('{y} {verb} the {k} {xs} ({stat}), {mv} from {v0} on {c0} to {v1} on {c1}', { y: yCap, verb, k, xs: xPl, stat: overallStat, mv: moveVerb, v0: startVal, c0: tc.categories[0], v1: endVal, c1: tc.categories[k - 1] })
      : rich('{y} did not change significantly across the {k} {xs} ({stat}; {v0} on {c0} vs {v1} on {c1}).', { y: yCap, k, xs: xPl, stat: overallStat, v0: startVal, c0: tc.categories[0], v1: endVal, c1: tc.categories[k - 1] });
    const s1 = sigOverall && Number.isFinite(flDiff) && flCi
      ? merge([...s1Parts, tr(c.rank ? ' (paired Hodges-Lehmann shift {df}{u}, 95% CI {lo} to {hi}' : ' (complete-case mean difference {df}{u}, 95% CI {lo} to {hi}', { df: fixed(flDiff, d), u: uSp, lo: fixed(flCi[0], d), hi: fixed(flCi[1], d) }),
          firstLastQ && firstLastQ.g && Number.isFinite(firstLastQ.g.estimate) ? tr('; Hedges\u2019 gz = {g}', { g: fixed(firstLastQ.i === 0 ? firstLastQ.g.estimate : -firstLastQ.g.estimate, 2) }) : '', ').'])
      : merge(sigOverall ? [...s1Parts, '.'] : s1Parts);

    /* Sentence 2: Consecutive step-by-step progression (never dumping all 28 pairs!) */
    let s2 = [];
    if (sigOverall && k >= 3) {
      const steps = [];
      for (let i = 0; i < k - 1; i++) {
        const q = findPair(i, i + 1);
        const df = diffDir(i, i + 1, q), ci = ciDir(i, i + 1, q);
        const sig = !!(q && q.p < c.alpha);
        const dir = sig ? (df > 0 ? 1 : df < 0 ? -1 : 0) : 0;
        steps.push({ i, j: i + 1, q, df, ci, sig, dir });
      }
      const allUp = steps.every(x => x.dir === 1);
      const allDown = steps.every(x => x.dir === -1);
      if (allUp || allDown) {
        const maxP = Math.max(...steps.map(x => x.q.p));
        s2 = rich('{y} {dir} significantly between every consecutive {x} from {a} to {b} (all Holm-adjusted {P} {p}).', {
          y: yCap, dir: allUp ? tr('increased') : tr('decreased'), x: xLow, a: tc.categories[0], b: tc.categories[k - 1], P, p: maxP < 0.001 ? '< 0.001' : '< ' + (maxP < 0.01 ? '0.01' : '0.05'),
        });
      } else {
        /* Detect a clean monotonic prefix followed by a plateau (e.g. Day 1..7 rise, Day 7->8 plateau) */
        let runEnd = 0;
        const firstDir = steps[0].dir;
        while (runEnd < steps.length && firstDir !== 0 && steps[runEnd].dir === firstDir) runEnd++;
        const tailFlat = runEnd >= 2 && steps.slice(runEnd).every(x => !x.sig);
        if (tailFlat) {
          const runSteps = steps.slice(0, runEnd);
          const maxRunP = Math.max(...runSteps.map(x => x.q.p));
          const pBound = maxRunP < 0.001 ? '< 0.001' : maxRunP < 0.01 ? '< 0.01' : '< 0.05';
          const lastStep = steps[steps.length - 1];
          const plateauSpan = runEnd === steps.length - 1
            ? tr('between {a} and {b}', { a: tc.categories[runEnd], b: tc.categories[k - 1] })
            : tr('from {a} to {b}', { a: tc.categories[runEnd], b: tc.categories[k - 1] });
          const plateauNum = runEnd === steps.length - 1 && lastStep.ci
            ? rich(c.rank ? ' (paired Hodges-Lehmann shift {df}{u}, 95% CI {lo} to {hi}; Holm-adjusted {P} = {p})' : ' (mean difference {df}{u}, 95% CI {lo} to {hi}; Holm-adjusted {P} = {p})', { df: fixed(lastStep.df, d), u: uSp, lo: fixed(lastStep.ci[0], d), hi: fixed(lastStep.ci[1], d), P, p: fmtR(lastStep.q) })
            : rich(' (all Holm-adjusted {P} \u2265 0.05)', { P });
          s2 = merge([...rich('{y} {dir} significantly each {x} from {a} to {b} (all Holm-adjusted {P} {p}); the pooled change {span} was uncertain', {
            y: yCap, dir: firstDir > 0 ? tr('increased') : tr('decreased'), x: xLow, a: tc.categories[0], b: tc.categories[runEnd], P, p: pBound, span: plateauSpan,
          }), ...plateauNum, '.']);
        } else {
          /* General case: name peak day and which consecutive transitions were significant */
          const vals = msMeans.map(x => x.mean);
          const peakIdx = vals.indexOf(Math.max(...vals));
          const sigSteps = steps.filter(x => x.sig);
          s2 = sigSteps.length
            ? rich('Consecutive-{x} changes were significant between {steps} (Holm-adjusted {P} < 0.05), with the highest average on {pk} ({val}{u}).', {
                x: xLow, steps: list(sigSteps.map(x => `${tc.categories[x.i]} and ${tc.categories[x.j]}`)), P, pk: tc.categories[peakIdx], val: fixed(vals[peakIdx], d), u: uSp,
              })
            : rich('Individual consecutive-{x} steps did not reach significance after Holm adjustment across all {n} pairs; the highest average was on {pk} ({val}{u}).', {
                x: xLow, n: ps.length, pk: tc.categories[peakIdx], val: fixed(vals[peakIdx], d), u: uSp,
              });
        }
      }
    }

    /* Sentence 3: Between-group curve comparison at each day (e.g. Female vs Male) */
    let s3 = [];
    if (tc.grouped) {
      const gNames = tc.series.map(s => s.name);
      const sigDays = tc.perTime.filter(pt => Number.isFinite(pt.pAdj) && pt.pAdj < c.alpha);
      const nsDays = tc.perTime.filter(pt => Number.isFinite(pt.pAdj) && pt.pAdj >= c.alpha);
      if (!sigDays.length) {
        s3 = rich('Comparing {gs} using all available readings at each {x}, {y} did not differ significantly at any {x} (all Holm-adjusted {P} \u2265 0.05).', { gs: list(gNames), x: xLow, y: yLow, P });
      } else {
        const lastSig = sigDays[sigDays.length - 1];
        const a0 = tc.categories[0], b0 = tc.categories[sigDays[0].ci - 1];
        const earlyPrefix = nsDays.length && sigDays[0].ci > 0 && nsDays.every(pt => pt.ci < sigDays[0].ci)
          ? (a0 === b0
              ? rich('Comparing {gs} using all available readings at each {x}, {y} did not differ significantly on {a} (Holm-adjusted {P} \u2265 0.05) and differed from {c} onward after adjustment', {
                  gs: list(gNames), x: xLow, y: yLow, a: a0, P, c: sigDays[0].label,
                })
              : rich('Comparing {gs} using all available readings at each {x}, {y} did not differ significantly on {a} to {b} (all Holm-adjusted {P} \u2265 0.05) and differed on {days} after adjustment', {
                  gs: list(gNames), x: xLow, y: yLow, a: a0, b: b0, P, days: list(sigDays.map(x => x.label)),
                }))
          : rich('Comparing {gs} using all available readings at each {x}, {y} differed on {days}', { gs: list(gNames), x: xLow, y: yLow, days: list(sigDays.map(x => x.label)) });
        if (tc.series.length === 2 && Number.isFinite(lastSig.diff) && Number.isFinite(lastSig.ciLo)) {
          const p0 = tc.series[0].points[lastSig.ci], p1 = tc.series[1].points[lastSig.ci];
          const higher = lastSig.diff > 0 ? tc.series[0].name : tc.series[1].name;
          const lower = lastSig.diff > 0 ? tc.series[1].name : tc.series[0].name;
          const absDiff = Math.abs(lastSig.diff), loA = lastSig.diff > 0 ? lastSig.ciLo : -lastSig.ciHi, hiA = lastSig.diff > 0 ? lastSig.ciHi : -lastSig.ciLo;
          s3 = merge([...earlyPrefix, ...rich(': {hi} exceeded {lo} on {days} (on {last}, {g0} {v0}{u} vs {g1} {v1}{u}; mean difference {df}{u}, 95% CI {clo} to {chi}; Holm-adjusted {P} = {p}).', {
            hi: higher, lo: lower, days: list(sigDays.map(x => x.label)), last: lastSig.label,
            g0: tc.series[0].name, v0: fixed(p0.mean, d), g1: tc.series[1].name, v1: fixed(p1.mean, d), u: uSp,
            df: fixed(absDiff, d), clo: fixed(loA, d), chi: fixed(hiA, d), P, p: fmtP(lastSig.pAdj),
          })]);
        } else {
          s3 = merge([...earlyPrefix, ...rich(' (all Holm-adjusted {P} < 0.05).', { P })]);
        }
      }
    }

    const para1 = merge([...s1, ...(s2.length ? [' ', ...s2] : []), ...(s3.length ? [' ', ...s3] : []), ' ', tr('All {n} pairwise {x} comparisons (with unadjusted 95% CIs and Holm-adjusted P values) are given in Table {tn}.', { n: ps.length, x: xLow, tn: tc.grouped ? 3 : 2 })]);

    /* Table 1: Summary by day (complete rows) */
    const t1 = {
      title: tr('Summary by {x} (complete rows)', { x: xLow }),
      columns: [cap(xLow), cap(c.many), c.rank ? tr('{name}\nmedian', { name: withUnit(m) }) : tr('{name}\nmean (95% CI)', { name: withUnit(m) })],
      rows: tc.categories.map((lbl, gi) => {
        const x = msMeans[gi];
        return [lbl, String(c.ns[gi]), c.rank ? fixed(pr.groups[gi].median, d) : tr('{mean} ({lo} to {hi})', { mean: fixed(x.mean, d), lo: fixed(x.ci[0], d), hi: fixed(x.ci[1], d) })];
      }),
    };

    /* Table 2 (when grouped): Per-day group comparison using all available readings */
    const tables = [t1];
    if (tc.grouped) {
      const ebLbl = tc.errorBar === 'iqr' ? tr('median [IQR] (n)') : tc.errorBar === 'sd' ? tr('mean \u00b1 SD (n)') : tr('mean \u00b1 95% CI (n)');
      const cols2 = [cap(xLow), ...tc.series.map(s => `${s.name}\n${ebLbl}`)];
      if (tc.series.length === 2) cols2.push(m.unit ? tr('Difference ({u})\n(95% CI)', { u: m.unit }) : tr('Difference\n(95% CI)'), rich('{P} (Holm)', { P }));
      else cols2.push(rich('{P} (Holm)', { P }));
      const rows2 = tc.perTime.map(pt => {
        const rowVals = [pt.label];
        let testableGroups = 0;
        for (const s of tc.series) {
          const q = s.points[pt.ci];
          if (!q || !q.n) { rowVals.push('-'); continue; }
          if (q.n >= 2) testableGroups++;
          if (q.n < 2) {
            rowVals.push(`${fixed(q.mean, d)} (${tr('CI unavailable')}, n = ${q.n})`);
          } else {
            rowVals.push(tc.errorBar === 'iqr'
              ? `${fixed(q.median, d)} [${fixed(q.q1, d)}, ${fixed(q.q3, d)}] (${q.n})`
              : tc.errorBar === 'sd'
                ? `${fixed(q.mean, d)} \u00b1 ${fixed(q.sd, Math.max(2, d))} (${q.n})`
                : `${fixed(q.mean, d)} \u00b1 ${fixed(q.ciHalf, Math.max(2, d))} (${q.n})`);
          }
        }
        if (tc.series.length === 2) {
          rowVals.push(testableGroups >= 2 && Number.isFinite(pt.diff) ? `${fixed(pt.diff, d)} (${fixed(pt.ciLo, Math.max(2, d))} to ${fixed(pt.ciHi, Math.max(2, d))})` : tr('Untestable'));
          rowVals.push(testableGroups >= 2 && Number.isFinite(pt.pAdj) ? fmtP(pt.pAdj) : tr('Untestable'));
        } else {
          rowVals.push(testableGroups >= 2 && Number.isFinite(pt.pAdj) ? fmtP(pt.pAdj) : tr('Untestable'));
        }
        return rowVals;
      });
      tables.push({ title: tr('Group comparison by {g} at each {x} (all available readings)', { g: tc.groupName || tr('group'), x: xLow }), columns: cols2, rows: rows2 });
    }

    /* Table 3 (or Table 2 if ungrouped): Pairwise comparisons between days */
    const log = /^log(?!rank)/.test(c.test || '');
    const hasG = ps.some(x => x && x.g && Number.isFinite(x.g.estimate));
    const du = !log && m.unit ? (m.unit === '%' ? tr('percentage points') : m.unit) : '';
    const gOf = x => (x && x.g && Array.isArray(x.g.ci) ? tr('{mean} ({lo} to {hi})', { mean: fixed(x.g.estimate, 2), lo: fixed(x.g.ci[0], 2), hi: fixed(x.g.ci[1], 2) }) : x && x.g ? fixed(x.g.estimate, 2) : NK());
    const estOf = x => (!x ? NK() : log ? (x.ratio && Array.isArray(x.ratio.ci) ? tr('{mean} ({lo} to {hi})', { mean: fixed(x.ratio.estimate, 2), lo: fixed(x.ratio.ci[0], 2), hi: fixed(x.ratio.ci[1], 2) }) : NK()) : x.ci ? diffCI(m, x) : Number.isFinite(x.diff) ? fixed(x.diff, d) : NK());
    const tPairsCols = [tr('Pair of {xs}', { xs: xPl }), log ? tr('Ratio\n(95% CI)') : c.rank ? (du ? tr('Hodges-Lehmann shift ({unit})\n(95% CI)', { unit: du }) : tr('Hodges-Lehmann shift\n(95% CI)')) : du ? tr('Difference ({unit})\n(95% CI)', { unit: du }) : tr('Difference\n(95% CI)')];
    if (hasG) tPairsCols.push(c.gName ? tr('{name}\n(95% CI)', { name: c.gName }) : tr("Hedges' gz\n(95% CI)"));
    tPairsCols.push(rich('{P} (Holm)', { P }));
    const tPairsRows = ps.map(q => {
      const r = [tr(log ? '{b} over {a}' : '{b} minus {a}', { b: tc.categories[q.j], a: tc.categories[q.i] }), estOf(q)];
      if (hasG) r.push(gOf(q));
      r.push(fmtC(q));
      return r;
    });
    tables.push({ title: tr('Pairwise comparisons between {xs} (complete rows)', { xs: xPl }), columns: tPairsCols, rows: tPairsRows });

    return {
      id: 'results', heading: tr('Results'), tables,
      paragraphs: [para1, tr('How the test was chosen, the checks and the methods are in the supplementary information.')],
      screenOnly: [1],
    };
  }

  function reportBody(c) {
    if (!c.worded) return { title: c.plan.title || NKcap(), sections: [...storySection(c), ...planOf(c), methodsSection(c), { id: 'results', heading: tr('Results'), tables: [], paragraphs: [noWords(c)] }], figure: figureCaption(c) };
    if (c.data && c.data.timeCourse) {
      const tm = timeCourseMethods(c), trs = timeCourseResults(c);
      if (tm && trs) return { title: c.plan.title || NKcap(), sections: [...storySection(c), ...planOf(c), tm, trs], figure: sectionOf('figure', c, () => figureCaption(c)) };
    }
    const doc = docOf(c.test);
    if (doc) return { title: c.plan.title || NKcap(), sections: [...storySection(c), ...planOf(c), methodsSection(c), Object.assign({ id: 'results', heading: tr('Results') }, doc.results(c, KIT))], figure: doc.figure(c, KIT) };
    return { title: c.plan.title || NKcap(), sections: [...storySection(c), ...planOf(c), sectionOf('methods', c, () => methodsSection(c)), sectionOf('results', c, () => resultsSection(c))], figure: sectionOf('figure', c, () => figureCaption(c)) };
  }

  /* ---------------- the supplementary information ---------------- */
  const row = (label, value) => ({ label, value });
  /* the helpers a family's report words are written with (families/registry.js, report) */
  /* a family's report words: kit.fmtP is the sentence form ("< 0.001 (0.00042)"), kit.fmtCell the table form ("< 0.001") (job figure-words, 5 Dec 2026) */
  const fmtS = p => fmtT({ p });
  const KIT = Object.freeze({ tr, rich, merge, bound, P, I, fixed, fmtP: fmtS, fmtCell: fmtP, fmtT, fmtR, NK, row, R, inText, own, norm, list, withUnit, dp, cap, word, range, means, missingLine, runsLine, planDay,
    /* for the families, afterData means "not shown to be before the data": a plan is before the data only when 0 was recorded (B2; science review 16 Dec 2026), so a timing that is unknown or not recorded never reads as set in advance */
    afterData: c => !(c && c.sealed && c.sealed.dataEntered === 0) });
  function howSection(c) {
    const ms = c.measures;
    /* a test whose data are not groups (a correlation) words its question and its unit itself (words.how) */
    const hw = words(c.test, c.k) && words(c.test, c.k).how ? words(c.test, c.k).how(c, KIT) : null;
    const dq = docOf(c.test) && docOf(c.test).question ? docOf(c.test).question(c, KIT) : '';   /* reportDoc.question: a family's own question */
    const q = c.plan.question || dq || (hw ? hw.question : tr('Whether the {k} {many} differ in {what}', { k: word(c.k), many: c.fMany, what: ms.map(inText).join(tr(' and in ')) }));
    const gu = docOf(c.test) && docOf(c.test).groupsUnit ? docOf(c.test).groupsUnit(c, KIT) : null;   /* a family with its own report words its groups and unit (reportDoc.groupsUnit) */
    const groupsUnit = gu || (hw ? hw.unit[1] : tr('{k} {many}, {per} {units} each.', { k: c.k, many: c.fMany, per: range(c.nsAll), units: c.many }) + ' ' +
      (c.nest ? tr('The {rows} {inside} shared {n} {many}; the mean of each {one} is one value, so each {one} is the experimental unit', { rows: c.nest.rows, inside: c.nest.many, n: c.nest.holders, many: c.many, one: c.one })
        : c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept })
        : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many })));
    const doc = docOf(c.test), nP = !doc && ms.length ? (pairs(R(c, ms[0]).primary, c.groups, c.test) || []).length : 0;
    const test = doc ? doc.testRow(c, KIT) : words(c.test, c.k).testRow(c, nP, KIT);
    const day = c.sealed ? planDay(c.sealed.at) : '';
    const plan = afterData(c) || timingUnknown(c) ? (day ? tr('Written on {date}. The test is the one the plan named', { date: day }) : tr('The test is the one the plan named'))
      : c.sealed ? tr('Sealed on {at}, before the data. The test is the one the plan named, so it was not chosen after seeing the data', { at: c.sealed.at })
      : '';   /* no stamp: no Plan row (Daniel, 3 Dec 2026, raw/2026-12-03-daniel-drop-not-known-nothing-sealed-*: "if they have a stamp, they have a stamp. If they don't, they don't") */
    const rows = [row(tr('Question'), q), row(hw ? hw.unit[0] : tr('Groups and unit'), groupsUnit), row(tr('Test'), test)];
    if (plan) rows.push(row(tr('Plan'), plan));
    return { id: 'how', heading: tr('How the test was chosen'), rows };
  }
  function checksSection(c) {
    const ms = c.measures, rows = [], own = (docOf(c.test) || words(c.test, c.k)).checkRows;
    /* a family with its own checks (reportDoc or report .checkRows: paired has no independent groups to check the spread of, counts checks expected counts): its rows, then the missing values */
    /* a reportDoc may word its own missing values (families/blocks.js: rows of a design, never the plan's subjects; fix round 1 of job stats-g3-s1) */
    const ownMissing = docOf(c.test) && docOf(c.test).missingLine;
    if (own) return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [...own(c, KIT), row(tr('Missing values'), ownMissing ? ownMissing(c, KIT) : missingLine(c))] };
    rows.push(row(tr('Independence'), c.nest ? tr('The {inside} in one {one} are not independent of each other, so each {one} was averaged and counted once: the {one} is the unit', { inside: c.nest.many, one: c.one })
      : c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
      : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })));
    if (c.rank || c.ownShape) rows.push(row(tr('Shape of the data'), words(c.test, c.k).shapeRow(c, KIT)));
    else spreadAndShape(c, rows);
    const nPairs = ms.length ? (pairs(R(c, ms[0]).primary, c.groups, c.test) || []).length : 0;
    /* the Welch family: the differences with their 95% CI are in Effect sizes below; said once that those intervals are not adjusted */
    const unadj = !c.rank && c.k > 2 ? ['. ' + tr('The 95% CIs of the differences are for each pair alone and are not adjusted')] : [];
    rows.push(row(tr('Several pairs'), c.k > 2
      ? merge([...rich(ms.length > 1 ? "{n} pairs are compared per measure, so a small {P} can arise by chance. Holm's adjustment was applied to the {P} of each pair; an overall {P} is not adjusted"
        : "{n} pairs are compared, so a small {P} can arise by chance. Holm's adjustment was applied to the {P} of each pair; an overall {P} is not adjusted", { n: cap(word(nPairs)), P }), ...unadj])
      : tr('Only one pair is compared, so no adjustment was needed')));
    rows.push(row(tr('Missing values'), missingLine(c)));
    return { id: 'checks', heading: tr('Assumption checks and what was found'), rows };
  }
  function spreadAndShape(c, rows) {
    const ms = c.measures;
    // spread: "SD of silk productivity: Leaf 1.36, Blend 0.91, Pellet 1.40 (%); largest over smallest 1.5. Cocoon weight: ... (g); ratio 1.2."
    let worst = 0;
    const parts = ms.map((m, i) => {
      const s = sds(c, m), r = Math.max(...s) / Math.min(...s);
      worst = Math.max(worst, r);
      const unit = m.unit ? tr(' ({unit})', { unit: m.unit }) : '';
      return i === 0
        ? tr('SD of {name}: {values}{unit}; largest over smallest {r}.', { name: inText(m), values: c.groups.map((g, gi) => g + ' ' + fixed(s[gi], 2)).join(', '), unit, r: fixed(r, 1) })
        : tr('{name}: {values}{unit}; ratio {r}.', { name: m.name, values: s.map(x => fixed(x, 2)).join(', '), unit, r: fixed(r, 1) });
    });
    const meaning = worst < 1.25 ? tr("The spread was similar in every {f}; Welch's test does not require equal spread, so it was kept", { f: c.fOne })
      : worst < 2 ? tr("The spread differed a little, which Welch's test allows, so it was kept")
        : tr("The spread differed between {many}. Welch's test allows this, so it was kept, but the means are less precise where the spread is large", { many: c.fMany });
    rows.push(row(tr('Spread'), parts.join(' ') + ' ' + meaning));
    // normality: Shapiro-Wilk on the residuals, from the primary result's checks
    const sw = ms.map(m => ({ m, ck: (R(c, m).primary.result.checks || []).find(x => x.id === 'residual_shape') }));
    if (!sw.length || sw.some(x => !x.ck)) rows.push(row(tr('Normality'), tr('Shapiro-Wilk on the residuals: not known. Until it is run, the report does not say the data are normal')));
    else if (sw.some(x => x.ck.reason === 'too_few_per_group_for_shape' || x.ck.reason === 'too_few_to_judge')) {   // Daniel's words, 29 Nov 2026; engine/results residualCheck (fewer than 4k values in a group) and normrule.mjs (too few to catch clearly skewed data at least half the time). The page adds the full stop
      const nr = sw.find(x => x.ck.reason === 'too_few_to_judge'), ck = nr && nr.ck, basis = ck && ck.basis, units = n => (n === 1 ? c.one : c.many);
      const least = ck ? ck.n : Math.min(...sw.map(x => x.ck.smallestGroup).filter(Number.isFinite), ...c.ns);
      const withN = basis === 'pairs' ? tr('not run. With {n} pairs, this check cannot reliably tell normal from non-normal data.', { n: least })
        : basis === 'in_groups' || basis === 'in_cells' ? tr(basis === 'in_groups' ? 'not run. With {n} {units} in {k} groups, this check cannot reliably tell normal from non-normal data.' : 'not run. With {n} {units} in {k} cells, this check cannot reliably tell normal from non-normal data.', { n: least, units: units(least), k: ck.k })
          : basis === 'table' ? tr('not run. With {n} {units} in {k} conditions, this check cannot reliably tell normal from non-normal data.', { n: least, units: units(least), k: ck.k })
            : basis === 'curve' ? tr('not run. With {n} {units} and {p} fitted parameters, this check cannot reliably tell normal from non-normal data.', { n: least, units: units(least), p: ck.parameters })
              : basis === 'values' ? tr('not run. With {n} {units}, this check cannot reliably tell normal from non-normal data.', { n: least, units: units(least) })
                : tr(basis === 'smallest_cell' ? 'not run. With {n} {units} in the smallest cell, this check cannot reliably tell normal from non-normal data.' : 'not run. With {n} {units} in the smallest group, this check cannot reliably tell normal from non-normal data.', { n: least, units: units(least) });
      rows.push({ ...row(tr('Normality check'), withN.replace(/\.$/, '')), key: 'Normality' }); }
    else {
      const found = sw.map(x => bound(tr('{name} W = {w}, P = {p}', { name: inText(x.m), w: fixed(x.ck.value, 2), p: fmtP(x.ck.p) })).replace(/P (?=<)/, 'P = \u0001'));
      const off = sw.filter(x => x.ck.outcome !== 'no_departure').map(x => inText(x.m));
      const meaningN = !off.length
        ? tr("The residuals did not depart significantly from a normal shape, so Welch's test was kept. With {per} {units} per {f} this check can miss a departure, so the extra checks below repeat the comparison without assuming it", { per: range(c.nsAll), units: c.many, f: c.fOne })
        : sw.some(x => x.ck.outcome !== 'no_departure' && ['model_residuals', 'residuals_standardised', 'residuals_of_two_way_table'].includes(x.ck.on))   // pooled residuals of a table or model: unequal spread also trips the check (condition SDs 1, 1, 4 rejected normal data 13% of the time)
          ? tr("The residuals of {which} depart from a normal shape or have unequal spread. Welch's test was kept, because Tally does not switch tests on a pre-test; the extra checks below show whether the conclusion depends on it", { which: list(off) })
          : tr("The residuals of {which} depart from a normal shape. Welch's test was kept, because Tally does not switch tests on a pre-test; the extra checks below show whether the conclusion depends on it", { which: list(off) });
      const swLabel = sw.some(x => x.ck.on === 'residuals_standardised' || x.ck.on === 'residuals_standardised_within_group') ? 'Shapiro-Wilk on the pooled within-group standardised residuals: {found}. {meaning}' : 'Shapiro-Wilk on the residuals: {found}. {meaning}';
      rows.push(row(tr('Normality'), rich(swLabel, { found: found.join('; ').replace(/P = /g, '\u0000'), meaning: meaningN })
        .flatMap(r => (typeof r === 'string' ? r.split('\u0000').flatMap((s, n) => (n ? [{ text: 'P', italic: true }, s.charAt(0) === '\u0001' ? ' ' + s.slice(1) : ' = ' + s] : [s])) : [r])).filter(r => r !== '')));
    }
  }
  /* the units left out of one outcome: "M3 excluded for failed QC; M2 because a reading was missing" (at most 6 ids a reason) */
  function ledLeft(l) {
    return ledParts(l).map(p => {
      const who = p.ids.length ? (p.ids.length > 6 ? p.ids.slice(0, 6).join(', ') + ' ' + tr('and {m} more', { m: p.ids.length - 6 }) : p.ids.join(', ')) : String(p.n), v = { who, was: wasOf(p.n), why: p.why };
      /* only a mark is an exclusion; a missing value or reading is said as missing (science review 16 Dec 2026) */
      return p.reason === 'excluded' ? tr('{who} {was} excluded {why}', v) : p.reason === 'unassigned' ? tr('{who} {was} left out {why}', v)
        : p.reason === 'incomplete' ? tr('{who}: a reading was missing', v) : p.text ? tr("{who}: no value ('{text}')", { who, text: p.text.slice(0, 20) }) : tr('{who}: no value', v);
    }).join('; ');
  }
  function ledMissing(c) {
    const ls = c.measures.map(m => [m, ledOf(c, m)]), same = ls.every(x => ledSig(c, x[1]) === ledSig(c, ls[0][1]));
    const body = same ? ledLeft(ls[0][1]) : ls.map(([m, l]) => m.name + ': ' + (l.omitted.total ? ledLeft(l) : tr('none left out'))).join('. ');
    const used = same ? tr('The analysis used the {n} {many} that remain; nothing was filled in or estimated', { n: ls[0][1].analysed, many: ls[0][1].analysed === 1 ? c.one : c.many }) : tr('Nothing was filled in or estimated');
    return [tr('{e} {many} entered.', { e: ls[0][1].entered, many: c.many }), body + '.', used].join(' ');
  }
  function missingLine(c) {
    if (c.nest && c.nest.gaps) return gapLine(c) + ' ' + tr('Nothing was filled in or estimated');
    const entered = c.entered;
    /* the ledger: every unit left out of each outcome, with its reason (the first listed by name, a few ids at most) */
    if (c.ledgerOn && !ledPlain(c) && c.measures.some(m => ledOf(c, m).omitted.total > 0)) return ledMissing(c);
    /* sub-unit omissions inside surviving units (e.g. a manually excluded technical replicate well inside an otherwise complete sample) */
    if (c.ledgerOn && c.measures.some(m => { const su = ledOf(c, m).subunits; return su && su.entered > su.analysed; })) {
      const parts = c.measures.map(m => {
        const l = ledOf(c, m), su = l.subunits;
        if (!su || su.entered <= su.analysed) return '';
        const drop = su.entered - su.analysed, excl = Number.isInteger(su.excluded) ? su.excluded : 0;
        const whyList = Array.isArray(su.reasons) ? su.reasons.filter(Boolean) : [];
        const detail = excl > 0 ? tr('{e} excluded', { e: excl }) + (whyList.length ? ': ' + whyList.join('; ') : '') : '';
        const base = tr('{d} of {e} readings left out ({a} analysed across {n} {many})', { d: drop, e: su.entered, a: su.analysed, n: l.analysed, many: l.analysed === 1 ? c.one : c.many });
        return (c.measures.length > 1 ? m.name + ': ' : '') + base + (detail ? ' (' + detail + ')' : '');
      }).filter(Boolean);
      if (parts.length) return parts.join('; ') + '. ' + tr('Nothing was filled in or estimated');
    }
    const left = Array.isArray(c.data.leftOut) ? c.data.leftOut : [];
    /* the units left out because a value is missing, for every measure that has some (the text read as missing is said when it was not a blank) */
    const lmOf = m => { const r = c.results[m.key]; return r && r.unit && r.unit.leftMissing > 0 ? r.unit : null; };
    const lmWords = (u, one, many) => { const n = u.leftMissing, tx = Array.isArray(u.leftMissingText) ? u.leftMissingText : [], empty = n - tx.reduce((a, x) => a + x.count, 0);
      const parts = [empty > 0 ? tr('{n} empty', { n: empty }) : '', ...tx.map(x => tr("{n} '{text}'", { n: x.count, text: String(x.text).slice(0, 20) }))].filter(Boolean).join(', ');
      return tr('{n} {units} left out: a value is missing', { n, units: n === 1 ? one : many }) + (tx.length ? ' (' + parts + ')' : ''); };
    const lmAll = c.measures.map(m => [m, lmOf(m)]).filter(x => x[1]), lm = lmAll.reduce((a, x) => a + x[1].leftMissing, 0);
    if (!c.missing && !left.length && !lm) {
      const what = c.measures.length > 1 ? tr('both {noun}', { noun: c.data.measuredNoun || tr('values') }) : tr('a value');
      return entered === c.units || entered == null ? tr('None: all {n} {many} have {what}, and all were used', { n: c.units, many: c.many, what })
        : tr('{n} of {entered} {many} were used; why the others are not in the analysis is not known', { n: c.units, entered, many: c.many });
    }
    const each = left.map(x => {
      const how = x.entirely ? tr('left out entirely') : x.from ? tr('left out from {from} onward; its earlier values were kept', { from: x.from })
        : tr('whether left out entirely or from a point onward is not known');
      return tr('{id}{group}: {how}, because {why}', { id: x.id || NK(), group: x.group ? tr(' ({g})', { g: x.group }) : '', how, why: (typeof x.reason === 'string' && x.reason.trim() && !/^[a-z0-9]+(_[a-z0-9]+)+$/.test(x.reason.trim())) ? x.reason : NK() });
    });
    const counted = c.results[c.measures[0].key].input.missing.filter(m => m.count).map(m => tr('{g} {n}', { g: m.name, n: m.count }));
    const head = lm ? lmAll.map(([m, u]) => (c.measures.length > 1 ? m.name + ': ' : '') + lmWords(u, c.one, c.many)).join('; ') + '.'
      : c.missing ? tr('{n} empty {cells} ({which}).', { n: c.missing, cells: c.missing === 1 ? tr('cell') : tr('cells'), which: counted.join(', ') }) : '';
    return [head, each.join('; ') + (each.length ? '.' : ''), tr('The analysis used the {n} values that remain; nothing was filled in or estimated', { n: c.total })].filter(Boolean).join(' ');
  }
  function robustSection(c) {
    const rows = c.measures.map(m => {
      const r = R(c, m), main = pairs(r.primary, c.groups, c.test) || [];
      const bits = [], disagree = [];
      let ran = 0;
      for (const e of r.robustness || []) {
        const nameF = words(c.test, c.k).checkName(e.test, c, KIT) || e.test;
        /* with each group against one group planned, an extra check that made every pair is read for the planned pairs only */
        const all = pairs(e, c.groups, c.test), ps = all && c.control && main.length ? all.filter(q => main.some(y => y.i === q.i && y.j === q.j)) : all;
        if (!e.result || !e.result.ok || !ps) { bits.push(tr('{name}: not known, not run', { name: nameF })); disagree.push(null); continue; }
        const overall = words(c.test, c.k).checkOverall(e, KIT);
        const pp = ps.map(q => (ps.length > 1 ? pairName(c, q) + ' ' : '') + fmtT(q)).join(', ');
        const label = ps.length > 1 ? rich('Holm-adjusted {P} for each pair: ', { P }) : rich('{P} = ', { P });
        bits.push(bound(merge([nameF + ': ', ...overall, ...(overall.length ? ['; '] : []), ...label, pp])));
        ran++;
        if (sigKey(c, ps) !== sigKey(c, main)) disagree.push(e.test);
      }
      const dis = disagree.filter(Boolean);
      const sigMain = main.filter(q => q.p < c.alpha);
      const same = sigMain.length ? tr('the same pairs differ ({pairs})', { pairs: sigMain.map(q => pairName(c, q)).join('; ') }) : tr('no pair differed significantly');
      const meaning = !ran ? tr('Whether the conclusion depends on the method is not known')
        : !dis.length ? tr("{Both} with {test}: {same}. So the conclusion does not depend on the method; it stands as reported, and nothing was changed", { Both: ran > 1 ? tr('Both agree') : tr('It agrees'), test: c.testThe, same })
          : tr(dis.length > 1 ? "{which} do not agree with {test} on which pairs differ. The report keeps {test}, as {chosen}, but this part of the result depends on the method and should be read with care"
            : "{which} does not agree with {test} on which pairs differ. The report keeps {test}, as {chosen}, but this part of the result depends on the method and should be read with care", { which: cap(list(dis.map(t => words(c.test, c.k).checkShort(t, KIT) || t))), test: c.testThe, chosen: c.sealed ? tr('planned') : tr('chosen') });
      const runs = [];
      bits.forEach(b => { runs.push(...(typeof b === 'string' ? [b] : b), '. '); });
      runs.push(meaning);
      return row(withUnit(m), merge(runs));
    });
    return {
      id: 'robust', heading: c.sealed && !afterData(c) && !timingUnknown(c) && c.plan.robustnessPlanned ? tr('Extra checks, planned in advance') : tr('Extra checks, not planned in advance'),
      paragraphs: [c.rank ? tr('These repeat the comparison with another method to check whether the main conclusion is sensitive to the statistical method.')
        : tr('These repeat the comparison with methods that assume less about the shape of the data to check whether the main conclusion is sensitive to the statistical method.')],
      rows,
    };
  }
  /* the engine's `validation` values (engine/results/superiority.mjs) and the plain label each gets beside its interval */
  function effectSection(c) {
    if (docOf(c.test)) return { id: 'effect', heading: tr('Effect sizes'), rows: docOf(c.test).effectRows(c, KIT) };
    const rows = c.measures.map((m, mi) => {
      const ps = pairs(R(c, m).primary, c.groups, c.test) || [];
      /* a rank test: the medians and the typical difference of each comparison with its 95% CI (the Result page's numbers) */
      const hasShort = ps.some(q => !q.ci && q.shortCi && Array.isArray(q.shortCi.ci) && Number.isFinite(q.diff));
      const fmtShift = q => (q.ci ? diffCI(m, q) : (q.shortCi && Array.isArray(q.shortCi.ci) && Number.isFinite(q.diff)
        ? tr('{mean} (approximate {lv}% CI {lo} to {hi})', { mean: fixed(q.diff, dp(m)), lv: String(Math.round(q.shortCi.level * 10000) / 100), lo: fixed(q.shortCi.ci[0], dp(m)), hi: fixed(q.shortCi.ci[1], dp(m)) })
        : Number.isFinite(q.diff) ? fixed(q.diff, dp(m)) : NK()));
      const found = c.rank
        ? tr('Median: {list}.', { list: R(c, m).primary.result.groups.map((x, gi) => c.groups[gi] + ' ' + fixed(x.median, dp(m))).join(', ') }) + ' ' +
          tr(hasShort ? 'Typical difference: {list}.' : 'Typical difference (95% CI): {list}.', { list: ps.map(q => tr('{b} minus {a}', { b: c.groups[q.j], a: c.groups[q.i] }) + ' ' + fmtShift(q)).join('; ') })
        : means(c, m).map((x, i) => meanCI(m, x, i === 0 && mi === 0)).join(', ') + '.';
      /* the Welch family: the difference of each comparison with its 95% CI (the Result page's numbers), after the plain words */
      const diffs = !c.rank && ps.some(q => q.ci) ? '. ' + cap(ps.filter(q => q.ci).map(q => tr('mean difference, {b} minus {a}: {mean}, 95% CI {lo} to {hi}', { b: c.groups[q.j], a: c.groups[q.i], mean: fixed(q.diff, dp(m)), lo: fixed(q.ci[0], dp(m)), hi: fixed(q.ci[1], dp(m)) })).join('; ')) : '';
      const sig = ps.filter(q => q.p < c.alpha);
      let meaning;
      if (!sig.length) meaning = c.rank ? tr('No pair differed significantly') : tr('No pair differed significantly, and the intervals overlap');
      else if (c.control) meaning = findings(c, m).replace(/\.$/, '');   /* each group against one group: said as the report says it */
      else {
        // a group that differs from every other, all in one direction, is "lower" or "higher"; the rest that do not differ are "alike"
        const odd = c.groups.map((_, gi) => gi).filter(gi => ps.filter(q => q.i === gi || q.j === gi).every(q => q.p < c.alpha));
        const bits = odd.map(gi => {
          const below = ps.filter(q => q.i === gi || q.j === gi).every(q => (q.i === gi ? q.dir > 0 : q.dir < 0));
          const above = ps.filter(q => q.i === gi || q.j === gi).every(q => (q.i === gi ? q.dir < 0 : q.dir > 0));
          return below ? tr('{g} is lower', { g: c.groups[gi] }) : above ? tr('{g} is higher', { g: c.groups[gi] }) : tr('{g} differs from the others', { g: c.groups[gi] });
        });
        const alike = ps.filter(q => !(q.p < c.alpha)).map(q => tr('{pair} did not differ significantly', { pair: pairName(c, q) }));
        /* no group differs from all the others (one clear pair of three): the Results sentence, so that the clear pair is never left out */
        meaning = bits.length ? [bits.join('; '), alike.join('; ')].filter(Boolean).map(cap).join('. ') : findings(c, m).replace(/\.$/, '');
      }
      return row(withUnit(m), found + ' ' + meaning + diffs);
    });
    /* a family with its own closing rows (the paired tests': Hedges' gz, the Hodges-Lehmann shift): in place of the two below */
    const closing = words(c.test, c.k).effectExtra;
    if (closing) return { id: 'effect', heading: tr('Effect sizes'), rows: rows.concat(closing(c, KIT)) };
    if (c.rank || c.ownShape) {
      /* the test's own effect sizes, the engine's: its family's words */
      rows.push(...words(c.test, c.k).effectRows(c, KIT));
      if (c.rank) rows.push(row(tr('Typical difference'), c.within
        ? tr('The paired Hodges-Lehmann estimate: the median of the pairwise averages (Walsh averages, including self-pairs) of the non-zero within-{one} differences', { one: c.one })
        : tr('The Hodges-Lehmann estimate: the median of all the differences between a value in one {f} and a value in the other', { f: c.fOne })));
      return { id: 'effect', heading: tr('Effect sizes'), rows };
    }
    // Hedges' g: 2-group Welch carries result.standardised; 3+ groups Welch ANOVA carries per-pair g in pairs()
    const std = c.measures.map(m => R(c, m).primary.result.standardised).filter(Boolean);
    if (std.length === c.measures.length && std.length) {
      rows.push(row(tr("Hedges' g"), c.measures.map((m, i) => tr('{name}: {g} (95% CI {lo} to {hi})', { name: m.name, g: fixed(std[i].estimate, 2), lo: fixed(std[i].ci[0], 2), hi: fixed(std[i].ci[1], 2) })).join('; ')));
    } else {
      const pairG = c.measures.map(m => {
        const ps = (pairs(R(c, m).primary, c.groups, c.test) || []).filter(q => q && q.g && Number.isFinite(q.g.estimate));
        if (!ps.length) return '';
        const txt = ps.map(q => {
          const pLbl = tr('{b} minus {a}', { b: c.groups[q.j], a: c.groups[q.i] });
          return Array.isArray(q.g.ci)
            ? tr('{pair}: {g} (95% CI {lo} to {hi})', { pair: pLbl, g: fixed(q.g.estimate, 2), lo: fixed(q.g.ci[0], 2), hi: fixed(q.g.ci[1], 2) })
            : tr('{pair}: {g}', { pair: pLbl, g: fixed(q.g.estimate, 2) });
        }).join('; ');
        return c.measures.length > 1 ? tr('{name}: {txt}', { name: m.name, txt }) : txt;
      }).filter(Boolean);
      rows.push(row(tr("Hedges' g"), pairG.length ? pairG.join('; ') : NKcap()));
    }
    return { id: 'effect', heading: tr('Effect sizes'), rows };
  }
  function dataSection(c) {
    const entered = c.entered;
    const isModelNoGroups = !!docOf(c.test) && /^(regression|partial_correlation|tweedie|one_variance|distribution_fit|mardia)$/.test(String(c.test || ''));
    const primRes = c.measures.length ? R(c, c.measures[0]).primary.result : null;
    const nsUse = c.test === 'box_m' && primRes && Array.isArray(primRes.counts) && primRes.counts.length ? primRes.counts : c.ns;
    const nGroup = Math.min(...nsUse) === Math.max(...nsUse) ? tr('{n} per {f}', { n: nsUse[0], f: c.fOne }) : tr('{r} per {f}', { r: range(nsUse), f: c.fOne });
    const v = entered == null ? tr('{n} analysed; how many were entered is not known', { n: c.units })
      : isModelNoGroups ? (entered === c.units
        ? tr('{e} entered{ids}; {used} analysed', { e: entered, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: tr('all {n}', { n: c.units }) })
        : tr('{e} entered{ids}; {used} analysed', { e: entered, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: String(c.units) }))
      : entered === c.units ? tr('{e} entered{ids}, {per}; {used} analysed', { e: entered, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', per: nGroup, used: tr('all {n}', { n: c.units }) })
      /* some not analysed: the per-group counts are of those analysed, so they follow that count (science review, job report-routes) */
      : tr('{e} entered{ids}; {used} analysed, {per}', { e: entered, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', per: nGroup, used: String(c.units) });
    const rows = [row(cap(c.many), v)];
    /* outcomes with their own units analysed: each said by name (the sentence above is the first outcome's) */
    if (c.ledgerOn && c.measures.length > 1 && c.measures.some(m => ledOf(c, m).analysed !== ledOf(c, c.measures[0]).analysed || differ([outNs(c, m), outNs(c, c.measures[0])]))) {
      rows[0] = row(cap(c.many), tr('{e} entered{ids}', { e: entered, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '' }) + '; ' + c.measures.map(m => { const ns = outNs(c, m), per = Math.min(...ns) === Math.max(...ns) ? tr('{n} per {f}', { n: ns[0], f: c.fOne }) : tr('{r} per {f}', { r: range(ns), f: c.fOne }); return tr('{name} {used} analysed, {per}', { name: m.name, used: ledOf(c, m).analysed, per }); }).join('; '));
    }
    if (c.nest && c.nest.gaps) rows.push(row(cap(c.nest.many), tr('{rows} of {planned} with a value, in the {n} {many} analysed; each {one} analysed as the mean of the {inside} present in it ({one} means of {inside} present)', { rows: c.nest.gaps.analysed, planned: c.nest.gaps.planned, n: c.nest.gaps.n, many: c.many, one: c.one, inside: c.nest.many })));
    else if (c.nest) rows.push(row(cap(c.nest.many), tr('{rows} in the {n} {many}; each {one} analysed as the mean of its {inside}', { rows: c.nest.rows, n: c.nest.holders, many: c.many, one: c.one, inside: c.nest.many })));
    const calc = c.measures.filter(m => m.formula).map(m => tr('{name} = {formula}, by the sheet (Table S1)', { name: withUnit(m), formula: m.formula }));
    if (calc.length) rows.push(row(tr('Calculated'), calc.join('; ')));
    return { id: 'data', heading: tr('Data used'), rows };
  }
  function softwareSection(c) {
    const s = c.data.software || {};
    const first = s.engine ? tr('Tally {t} (statistics engine {e}).', { t: s.tally || NK(), e: s.engine }) : tr('Tally {t}.', { t: s.tally || NK() });
    return { id: 'software', heading: tr('Software'), paragraphs: [first] };
  }
  function tableS1(c) {
    const t = c.data.table;
    if (!t || !Array.isArray(t.columns) || !Array.isArray(t.rows)) return null;
    const measured = (c.data.measured || []).map(lowerFirst), calc = c.measures.filter(m => m.formula).map(inText);
    /* the units entered, not the rows: a sheet of rows read within subjects has a row per subject and condition, so
       its rows are named readings (review round 4, walk-fix-b); what was measured is the sheet's own words, else the
       measures' names, and the list is left out when there is none */
    const whatList = measured.length || calc.length ? list(measured.concat(calc.map(x => tr('calculated {name}', { name: x })))) : list(c.measures.map(inText));
    const units = (c.within || c.plan.rate) && Number.isFinite(c.entered) ? c.entered : t.rows.length, readings = (c.within || !!c.plan.rate) && t.rows.length !== units;   /* one rate per unit: readings over time */
    const head = c.nest && c.plan.rate ? (whatList ? tr('The {r} readings of the {u} {inside} in the {n} {many}: {what}.', { r: t.rows.length, u: c.nest.rows, inside: c.nest.many, n: c.nest.holders, many: c.many, what: whatList }) : tr('The {r} readings of the {u} {inside} in the {n} {many}.', { r: t.rows.length, u: c.nest.rows, inside: c.nest.many, n: c.nest.holders, many: c.many }))
      : c.nest ? (whatList ? tr('The {r} {inside} in the {n} {many}: {what}.', { r: t.rows.length, inside: c.nest.many, n: c.nest.holders, many: c.many, what: whatList }) : tr('The {r} {inside} in the {n} {many}.', { r: t.rows.length, inside: c.nest.many, n: c.nest.holders, many: c.many }))
      : readings ? (whatList ? tr('The {r} readings of the {n} {many}: {what}.', { r: t.rows.length, n: units, many: c.many, what: whatList }) : tr('The {r} readings of the {n} {many}.', { r: t.rows.length, n: units, many: c.many }))
      : whatList ? tr('The {n} {many}: {what}.', { n: units, many: c.many, what: whatList }) : tr('The {n} {many}.', { n: units, many: c.many });
    /* a family whose rows are not units (a reading of a unit on each occasion) words the title itself: reportDoc.tableTitle */
    const doc = docOf(c.test), title = [{ text: tr('Table S1.'), bold: true }, ' ' + (doc && doc.tableTitle ? doc.tableTitle(c, KIT, { rows: t.rows.length, what: whatList }) : head)];
    const columns = t.columns.map(x => (x.unit ? tr('{name} ({unit})', { name: x.name, unit: x.unit }) : x.name));
    const rows = t.rows.map(r => r.map((v, i) => (t.columns[i] && Number.isInteger(t.columns[i].decimals) && v != null && !(typeof v === 'string' && !v.trim()) && Number.isFinite(+v) ? fixed(+v, t.columns[i].decimals) : (v == null || (typeof v === 'string' && !v.trim()) ? '' : String(v)))));
    return { title, columns, rows };
  }
  function si(plan, results, data) {
    const c = context(plan, results, data);
    if (!c.worded) return { title: c.plan.title || NKcap(), subtitle: tr('Supplementary information'), sections: [{ id: 'how', heading: tr('How the test was chosen'), rows: [row(tr('Test'), noWords(c))] }, dataSection(c), softwareSection(c)], table: tableS1(c) };
    return {
      title: c.plan.title || NKcap(), subtitle: tr('Supplementary information'),
      /* no extra checks run for the test (the paired tests): no section saying whether the conclusion depends on the method */
      sections: [howSection(c), sectionOf('checks', c, () => checksSection(c)), sectionOf('robust', c, () => c.measures.some(m => (R(c, m).robustness || []).filter(e => e && !/^histogram/.test(String(e.test || ''))).length) ? robustSection(c) : null), sectionOf('effect', c, () => effectSection(c)), sectionOf('data', c, () => dataSection(c)), softwareSection(c)].filter(Boolean),
      table: tableS1(c),
    };
  }

  /* ---------------- ARRIVE: the checklist module fed from the same inputs ----------------
     Each entry: the field arrive.js reads (state path), where it comes from, and the checklist row that shows it.
     tests/report-writer.test.mjs removes each field in turn and checks that row changes, so a misspelt name fails. */
  const ARRIVE_FIELDS = [
    { path: 'A.species', from: 'plan.species', item: '8a' },
    { path: 'A.strain', from: 'plan.strain', item: '8a' },
    { path: 'A.sex', from: 'plan.sex', item: '8a' },
    { path: 'A.factor', from: 'plan.factor.arrive', item: '1a' },
    { path: 'A.groups', from: 'results: group names', item: '1a' },
    { path: 'A.noControl', from: 'plan.noControl', item: '1a' },
    { path: 'A.measures', from: 'plan.measures[].name', item: '6a' },
    { path: 'A.primary', from: 'plan.primary', item: '6b' },
    { path: 'A.housing', from: 'plan.housing', item: '15' },
    { path: 'A.smallest', from: 'plan.smallest', item: '2b' },
    { path: 'A.unit', from: 'primary measure unit', item: '10a' },
    { path: 'design.G', from: 'results: number of groups', item: '7b' },
    { path: 'design.perGroup', from: 'results: n per group', item: '2a' },
    { path: 'design.used', from: 'results: n in total', item: '2a' },
    { path: 'design.unit', from: 'plan.unit.one', item: '1b' },
    { path: 'seals.plan', from: 'plan.sealed.fingerprint', item: '19' },
    { path: 'seals.planAt', from: 'plan.sealed.at', item: '19' },
    { path: 'results.n', from: 'results: n per group', item: '3c' },
    { path: 'results.desc', from: 'results: mean and SD per group', item: '10a' },
    { path: 'results.comps', from: 'results: differences with 95% CI', item: '10b' },
    { path: 'results.excluded', from: 'data.leftOut', item: '3b' },
  ];
  const setPath = (o, path, v) => { const ks = path.split('.'); let x = o; ks.slice(0, -1).forEach(k => { x = x[k] = x[k] || {}; }); x[ks[ks.length - 1]] = v; };
  function arriveState(plan, results, data) {
    const c = context(plan, results, data), pl = c.plan;
    const prim = c.measures.find(m => m.key === pl.primary) || c.measures[0];
    const state = { A: {}, design: {}, seals: {}, results: { lg: false }, stage: 'plan', tense: 'future' };
    if (results && Object.keys(results).length) { state.stage = 'end'; state.tense = 'past'; }
    const put = (path, v) => { if (v !== undefined && v !== null && v !== '') setPath(state, path, v); };
    put('A.species', pl.species); put('A.strain', pl.strain); put('A.sex', pl.sex);
    put('A.factor', pl.factor && pl.factor.arrive);
    /* two measurements of each unit (a correlation) and one column against a reference value have no groups: the checklist's group rows are left to be filled in */
    const vars = c.kind === 'variables' || c.kind === 'one';
    if (!vars) put('A.groups', c.groups.slice());
    put('A.noControl', pl.noControl === true ? true : pl.noControl === false ? false : undefined);
    put('A.measures', c.measures.map(inText));
    put('A.primary', pl.primary && prim ? inText(prim) : undefined);
    put('A.housing', pl.housing === 'alone' ? 'single' : undefined);
    put('A.smallest', pl.smallest);
    /* what Tally did and the user's own words (plan-novice L5): the checklist sentences read these, never assume them */
    for (const k of ['sizing', 'placeWord']) put('A.' + k, pl[k]);
    /* the report state holds the summary only: never a group, a seed or a code (QUESTIONS.md, "where the allocation is stored") */
    const al = pl.allocation && typeof pl.allocation === 'object' && !Array.isArray(pl.allocation) ? pl.allocation : null;
    if (al && Array.isArray(al.list)) {
      const withGroups = al.list.length > 0 && al.list.every(x => x && x.group != null);
      const every = al.balance && typeof al.balance.allGroupsEveryPlace === 'boolean' ? al.balance.allGroupsEveryPlace
        : withGroups && al.list.some(x => x.place) ? [...new Set(al.list.map(x => x.place))].every(pl2 => [...new Set(al.list.map(x => x.group))].every(g => al.list.some(x => x.place === pl2 && x.group === g))) : undefined;
      const sum = { method: al.method, groups: al.groups, unitLevel: al.unitLevel, n: al.n, k: al.k, blocks: al.blocks, varies: al.varies, placeWord: al.placeWord, constrained: al.constrained, fingerprint: al.fingerprint, keyFingerprint: al.keyFingerprint, list: al.list.map(x => (x.place != null ? { id: x.id, place: x.place } : { id: x.id })) };
      if (every !== undefined) sum.balance = { allGroupsEveryPlace: every };
      put('A.allocation', sum);
    } else put('A.allocation', pl.allocation);
    if (pl.measureOrder && typeof pl.measureOrder === 'object') put('A.measureOrder', { method: pl.measureOrder.method, list: Array.isArray(pl.measureOrder.list) ? pl.measureOrder.list.map(x => ({ id: x.id })) : [] });
    if (pl.codes && typeof pl.codes === 'object') put('A.codes', { perUnit: !!pl.codes.perUnit, groupCodeForPreparations: !!pl.codes.groupCodeForPreparations });
    if (pl.animal === false) put('A.animal', false);
    put('A.background', pl.background); put('A.aims', pl.aims);
    if (prim && prim.unit) put('A.unit', [prim.unit, prim.unitWord || prim.unit]);
    if (!vars) put('design.G', c.k);
    /* the primary outcome's own counts, never another outcome's */
    const pns = prim && c.ledgerOn ? outNs(c, prim) : c.ns, pled = prim && c.ledgerOn ? ledOf(c, prim) : null;
    if (!vars && pns.length && Math.min(...pns) === Math.max(...pns)) put('design.perGroup', pns[0]);
    put('design.used', pled ? pled.analysed : c.units); put('design.k', 1);
    put('design.unit', c.one);
    if (c.nest) {
      put('design.nested', true);
      put('design.cages', c.units);
      put('design.holderOne', c.one);
      put('design.holderMany', c.many);
      put('design.insideOne', c.nest.one);
      put('design.insideMany', c.nest.many);
      put('design.enteredInside', c.nest.gaps ? c.nest.gaps.planned : c.nest.rows);
      put('design.measuredInside', c.nest.gaps ? c.nest.gaps.analysed : c.nest.rows);
      if (c.nest.gaps && Array.isArray(c.nest.gaps.groups)) put('design.insideByGroup', c.nest.gaps.groups.map(q => ({ name: q.name, planned: q.planned, analysed: q.analysed, cages: q.cages })));
    }
    if (c.sealed) { put('seals.plan', c.sealed.fingerprint); put('seals.planAt', afterData(c) ? planDay(c.sealed.at) : c.sealed.at); if (afterData(c)) put('seals.planAfterData', true); }
    if (prim && !vars) {
      const r = R(c, prim);
      put('results.n', pns.slice());
      /* outcomes with their own n per group: each by name for 3c */
      if (c.ledgerOn && c.measures.length > 1) { const nb = c.measures.map(m => outNs(c, m)); if (differ(nb)) put('results.nBy', c.measures.map((m, i) => ({ name: inText(m), n: nb[i].slice() }))); }
      /* the checklist words this row as mean and SD: for a rank test (medians) it is left to be filled in */
      if (!c.rank && c.worded && !docOf(c.test) && Array.isArray(r.primary.result.groups)) put('results.desc', r.primary.result.groups.map(g => ({ mean: g.mean, sd: g.sd, n: g.n })));
      const ps = pairs(r.primary, c.groups, c.test) || [];
      // arrive.js writes "<group a> vs <group b>: est"; est is a minus b, so a is the later group
      /* the checklist words this row as "a vs b: estimate" with no name for the estimate: a rank test's typical
         difference can be 0 while the groups differ, so for a rank test the row is left to be filled in, as the means are */
      if (!c.rank && c.worded && !docOf(c.test)) put('results.comps', ps.filter(q => q.ci).map(q => ({ a: q.j, b: q.i, est: q.diff, lo: q.ci[0], hi: q.ci[1] })));
    }
    const left = Array.isArray(c.data.leftOut) ? c.data.leftOut : null;
    const hasSubunitOmit = !!(c.nest && c.nest.gaps) || (c.ledgerOn && c.measures.some(m => { const su = ledOf(c, m).subunits; return su && su.entered > su.analysed; }));
    if (c.ledgerOn && !ledPlain(c) && c.measures.some(m => ledOf(c, m).omitted.total > 0)) put('results.excluded', vars ? text(sectionOf('checks', c, () => ({ rows: [] })).rows.slice(-1).map(r => r.value)) : missingLine(c));
    else if ((left || c.leftMissing > 0 || hasSubunitOmit) && c.measures.length) put('results.excluded', c.missing || c.leftMissing || hasSubunitOmit || (left && left.length) ? (vars ? text(sectionOf('checks', c, () => ({ rows: [] })).rows.slice(-1).map(r => r.value)) : missingLine(c)) : []);
    else if (left) put('results.excluded', []);
    return state;
  }
  function arrive(plan, results, data) {
    const T = root.TallyArrive;
    if (!T) return null;
    const state = arriveState(plan, results, data);
    const rows = T.fill(state);
    // 7a and 7b: arrive.js was written for the mouse trial's tests; the writer states the tests and checks the engine ran
    const s = si(plan, results, data), get = id => s.sections.find(x => x.id === id);
    const how = get('how'), ck = get('checks');
    if (!ck || docOf(context(plan, results, data).test)) return rows;   /* a family with its own report words (reportDoc) leaves 7a and 7b to be filled in */   /* a test without wording: the checklist does not name a test or its checks */
    /* one column against a reference value has no spread of groups to compare: its normality alone */
    /* one column of yes or no answers (the exact binomial test) has no shape to check: its independence and its counts */
    const has = l => ck.rows.some(r => r.label === tr(l));
    const shape = has('Shape of the data') ? ['Shape of the data'] : context(plan, results, data).kind === 'one' ? (has('Normality') ? ['Normality'] : ['Independence', 'Counts']) : ['Spread', 'Normality'];
    const pairsOnly = context(plan, results, data).kind === 'variables';   /* a correlation has no spread of groups: 7b is left to be filled in */
    // a row is found by its key when it has one (the shown label may differ: "Normality check"), else by its label; a keyed row is quoted with its label
    const rowText = (sec, label) => { const r = sec.rows.find(q => (q.key ? q.key === label : q.label === tr(label))) || {}; return (r.key ? r.label + ': ' : '') + text(r.value); };
    for (const r of rows) {
      const said = s => /[A-Za-z0-9]/.test(String(s || '').replace(/^[^:]*:\s*/, ''));   /* a check with no value is left to be filled in, never marked complete as ". ." */
      const endDot = s => (/[.!?]$/.test(String(s || '').trim()) ? String(s || '').trim() : String(s || '').trim() + '.');
      if (r.id === '7a' && results && Object.keys(results).length) { const t7 = rowText(how, 'Test'), sw = text(get('software').paragraphs[0]); if (said(t7) && said(sw)) { r.text = endDot(t7) + ' ' + endDot(sw); r.status = 'filled'; r.source = 'report writer'; } else { r.text = ''; r.status = 'missing'; } }
      if (r.id === '7b' && !pairsOnly && results && Object.keys(results).length) { const parts = shape.map(l => rowText(ck, l)); if (parts.every(said)) { r.text = parts.map(x => x + '.').join(' ').replace(tr('the extra checks below'), tr('the extra checks in the supplementary information')); r.status = 'filled'; r.source = 'report writer'; } else { r.text = ''; r.status = 'missing'; } }
    }
    return rows;
  }

  /* ---------------- the disclosure (row 5.18, Simmons, Nelson and Simonsohn 2011, doi 10.1177/0956797611417632) ----------------
     Written from the sealed plan and the analyses run: all measures, all conditions, exclusions with reasons, the stopping rule, and
     deviations (an analysis outside the sealed confirmatory family is exploratory). Only with a sealed plan (the caller's rule).
       W.disclosure({ sealed: { at, dataEntered, plannedN }, measures: [names recorded], primary, groups: [names], leftOut: [{ id, group, entirely, from, reason }],
                      runs: [the project's runs], planned: { id, via, pairs, control, family: { n, text } } })
         -> { id: 'disclosure', heading, paragraphs: [text] }                                                                          */
  function disclosure(x) {
    const S = x.sealed || {}, P = x.planned || {}, F = P.family || { n: 0, text: '' }, ps = [];
    const ms = (x.measures || []).filter(Boolean), gs = (x.groups || []).filter(Boolean);
    const hasLeft = Array.isArray(x.leftOut), lo = hasLeft ? x.leftOut : [], lm = Number.isInteger(x.leftMissing) && x.leftMissing > 0 ? x.leftMissing : 0;
    ps.push(ms.length ? trn(ms.length, 'Measure recorded: {list}.', 'Measures recorded: {list}.', { list: list(ms) }) + (x.primary && ms.length > 1 ? ' ' + tr('Primary measure: {m}.', { m: x.primary }) : '') : tr('The measures recorded are not known.'));
    ps.push(gs.length ? trn(gs.length, 'Condition: {list}.', 'Conditions: {list}.', { list: list(gs) }) : tr('The conditions are not known.'));
    /* the ledger, when given (x.ledgers: one per outcome): the units entered, analysed and left out, with each reason, never recounted */
    const Ls = x.ledgers && typeof x.ledgers === 'object' ? Object.values(x.ledgers).filter(l => l && l.version === 1 && !l.error && l.consistent !== false && Number.isFinite(l.entered) && Number.isFinite(l.analysed) && l.omitted && Number.isFinite(l.omitted.total)) : [];
    const sig = l => l.analysed + '|' + ledPhrases(l).join(',');
    if (Ls.length && Ls.some(l => l.omitted.total > 0)) {
      const one = l => tr('{used} of {all} units were analysed', { used: l.analysed, all: l.entered }) + (l.omitted.total ? '; ' + list(ledPhrases(l)) : '');
      ps.push(Ls.every(l => sig(l) === sig(Ls[0])) ? cap(one(Ls[0])) + '.' : Ls.map(l => cap(tr('{name}: {what}', { name: (l.measure || []).join(', '), what: one(l) })) + '.').join(' '));
    } else if (lo.length || lm > 0) {
      const parts = [];
      if (lm > 0) parts.push(trn(lm, 'One unit was excluded because a reading was missing.', '{n} units were excluded because a reading was missing.', { n: lm }));
      if (lo.length) {
        const one = r => (r.group ? r.id + ' (' + r.group + ')' : String(r.id)) + ': ' + (String(r.reason || '').trim() || tr('no reason recorded'));
        parts.push(trn(lo.length, 'One value was left out, with its reason: {list}.', 'Values left out, each with its reason ({n}): {list}.', { list: lo.slice(0, 20).map(one).join('; ') + (lo.length > 20 ? '; ' + tr('and {m} more, listed in the supplementary information', { m: lo.length - 20 }) : '') }));
      }
      ps.push(parts.join(' '));
    } else if (hasLeft && x.runs && runList(x.runs).length > 0) {
      ps.push(tr('No values were left out.'));
    } else {
      ps.push(tr('Exclusions: no exclusion record was available to verify.'));
    }
    const n = Number(S.plannedN);
    ps.push(/^\d+$/.test(String(S.plannedN == null ? '' : S.plannedN).trim()) && n >= 1
      ? (S.plannedUnit && Number.isFinite(Number(S.plannedSubjects)) && Number(S.plannedSubjects) >= 1 && S.subjectUnit
        ? tr('Planned target: {n} {unit} ({m} {subjects}) per group. Stopping-rule and interim-analysis details were not recorded separately.', { n, unit: S.plannedUnit, m: Number(S.plannedSubjects), subjects: S.subjectUnit })
        : S.plannedUnit
          ? tr('Planned target: {n} {unit} per group. Stopping-rule and interim-analysis details were not recorded separately.', { n, unit: S.plannedUnit })
          : tr('Planned target: {n} per group. Stopping-rule and interim-analysis details were not recorded separately.', { n }))
      : tr('Stopping rule: the plan names no sample size, so no stopping point was fixed in advance.'));
    ps.push(F.text ? tr('Confirmatory family: {t}', { t: F.text }) : tr('Confirmatory family: none was recorded in the plan.'));
    const rs = runList(x.runs), ids = [P.id, P.via].filter(Boolean), seen = new Set(), dev = [];
    for (const r of rs) {
      const k = runKey(r); if (seen.has(k)) continue; seen.add(k);
      const nm = String(r.name || runShort(r));
      if (!ids.includes(r.test)) dev.push(tr('{t} is not in the planned family, so it is exploratory.', { t: nm }));
      else if ((r.pairs != null && P.pairs != null && r.pairs !== P.pairs) || (r.control || '') !== (P.control || '')) dev.push(tr('{t} was run with comparisons other than those planned, so it is exploratory.', { t: nm }));
    }
    if (S.dataEntered) dev.push(tr('The plan was written after data had been entered, so it cannot show that the analysis was decided first.'));
    ps.push(dev.length ? tr('Deviations from the plan: ') + dev.join(' ')
      : !rs.length ? tr('Deviations from the plan: no analysis run history was recorded, so deviations cannot be confirmed.')
      : tr('Deviations from the plan: none recorded in the run history. Every recorded primary analysis is in the planned family; any extra checks are exploratory and reported separately in the supplementary information.'));
    return { id: 'disclosure', heading: tr('Disclosure'), paragraphs: ps };
  }

  const api = Object.freeze({ disclosure, report, legend, si, arrive, arriveState, ARRIVE_FIELDS, text, tr, trn, fmtP, fmtT, fmtR, fixed, runsLine, runsTable, worded, rankWay });
  root.TallyReportWriter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

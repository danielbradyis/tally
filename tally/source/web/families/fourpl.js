// The dose-response family (job fam-4, 29 Nov 2026): a four-parameter logistic curve of a response measured at five or more doses,
// and the dose that gives half of the change between the curve's two plateaus (the EC50) with its 95% profile-likelihood CI. The
// data are two columns: the dose (the column that says what was given, as numbers) and the response. The engine (A.fourpl: drc's
// LL.4, y = c + (d - c) / (1 + exp(b (ln x - ln e))), e the EC50) gives the estimates, the EC50 only where the data pin it down
// inside the doses tested, the checks (lack of fit, the residuals' shape, more than one fit) and the three-parameter curve with the
// plateau c fixed at zero as its check fixed in advance. No test is made, so there is no P for the curve. Numbers come only from the
// engine; the figure's line is the engine's curve drawn from its four estimates (an SVG string; every name from a file is escaped).
// A unit without a dose or a response is left out whole by the hand-over and counted. The input kind is 'variables' (two columns set
// against each other, not groups of one measurement), so the report asks this file for each of its sections. The contract: families/registry.js.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = { fourpl: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { fourpl: 'Four-parameter logistic curve' };
  const NB = '\u00a0';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const minus = s => (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−');
  const num = (v, d) => (fin(v) ? minus(v.toFixed(d)) : '');
  /* a dose or an EC50: three significant digits, written out (3.41, 0.0052, 1250) */
  const sig = v => (fin(v) ? minus(String(Number(v.toPrecision(3)))) : '');
  const split = full => { const s = String(full == null ? '' : full).replace(/[\u0001\u0002]/g, ''), m = /\(([^)]*)\)\s*$/.exec(s); return { full: s, name: m ? s.replace(/\s*\([^)]*\)\s*$/, '') : s, unit: m ? m[1] : '' }; };
  const lower1 = s => { const w = s.split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? s : s.charAt(0).toLowerCase() + s.slice(1); };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* the texts the hand-over reads as a missing number in the response column (handover.js MISSING_TEXT): such a cell is a missing value here too */
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;

  /* ---------------- the engine ---------------- */
  /* input: the hand-over's { dose, y }, one place per unit */
  async function runs(A, id, input, options, unit, call) { return { primary: await call(A, id, input, options), robustness: [], power: null, means: [] }; }
  const fits = (id, input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return 'test_not_in_adapter';
    if (!Array.isArray(input.dose) || !Array.isArray(input.y)) return 'test_needs_dose_and_response';
    return input.dose.length !== input.y.length ? 'columns_differ_in_length' : null;
  };
  /* what the result keeps of the input: the doses and the responses, place i the same unit in both */
  const input = b => ({ groups: [{ name: 'dose', values: b.input.dose.slice() }, { name: 'response', values: b.input.y.slice() }], missing: [] });
  const plans = c => !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks) && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.slope;
  const planWords = (id, o, tr) => (id === 'fourpl' ? tr('Four-parameter logistic curve: the EC50 with its 95% profile-likelihood CI') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('One EC50 with its 95% CI; no test'), comparisons: tr('No test: one EC50') });
  /* the engine fitted the planned curve and reports (or withholds) its EC50 at the 95% level */
  const plannedAs = (an, pr) => !!pr && !!pr.curve && pr.curve.model === 'LL4' && !!pr.effect && pr.effect.kind === 'ec50' && (pr.effect.reported !== true || pr.effect.level === 0.95);

  /* ---------------- the datasheet: the dose and the response of each unit ---------------- */
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark the dose column as what was given, and a measurement column for the response.') };
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok || w.group < 0 || w.measure < 0) return need;
    const jd = w.group, jy = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const d = cell(jd, r), y = cell(jy, r);
      if (!d && !y) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === jy || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: d && y && !MISSING.test(y) ? d + '\t' + y : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const hy = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order: groupNames, measure: hy[0], unit: hy[3], unitShort: PL().unitShort(hy[3]), groupCol: t.cols[jd].name, measureCol: t.cols[jy].name,
      decimals: decimalsOf(X, t, jy), others: (w.measures || []).filter(j => j !== jy).map(j => t.cols[j].name), holder: '' };
  }
  function screen(d, an, { tr, trn }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const vs = live.map(r => r.value.split('\t')), numeric = vs.every(v => v.every(c => NUMERIC.test(c))), doses = new Set(vs.map(v => (NUMERIC.test(v[0]) ? Number(v[0]) : v[0])));
    return { card: tr('Fit a dose-response curve'), title: tr('Fit a dose-response curve'),
      heads: [tr('Columns'), tr('Doses'), tr('Readings'), tr('Values'), tr('Left out or died')],
      cells: [d.groupCol + ', ' + d.measureCol, String(doses.size), String(live.length), tr('Numbers'), [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[doses.size >= 5, tr('Five doses or more')], [numeric, tr('Numeric values')], [numeric && vs.every(v => Number(v[0]) >= 0), tr('No dose below zero')]] };
  }

  /* ---------------- the facts of a result, for the page and the report alike ---------------- */
  /* pr: the engine's result; dose, y: { name, unit } of the two columns; dec: the decimals of the response; pOf(c): a P as the caller writes it */
  function facts(pr, dose, y, dec, pts, pOf) {
    /* a curve the data cannot identify has no estimates here: the engine keeps its numbers apart as information only, and they are not shown */
    const cv = pr.curve, est = cv.reportable === true && cv.estimates ? cv.estimates : null, se = cv.se || {}, e = pr.effect;
    /* drc's LL.4: with b below zero the curve runs from c at low doses to d at high doses, with b above zero from d to c */
    const low = est ? (est.b < 0 ? 'c' : 'd') : null, high = est ? (est.b < 0 ? 'd' : 'c') : null;
    return { pr, cv, est, se, e, dose, y, du: dose.unit ? ' ' + dose.unit : '', d: Math.min(4, Math.max(0, dec || 0) + 1), pts, pOf, low, high, n: pr.counts.total, shown: !!est && cv.reportable === true,
      rising: est ? est[high] > est[low] : null };   /* shown: the curve is drawn and its estimates are listed */
  }
  const ecCi = (x, q, tr) => (q && Array.isArray(q.ci) && fin(q.ci[0]) && fin(q.ci[1]) ? tr('95% CI').replace(' ', NB) + ' ' + sig(q.ci[0]) + ' ' + tr('to') + ' ' + sig(q.ci[1]) + x.du : '');
  /* the sentence: which way the response goes with dose, and the EC50 with its interval, or why none is reported */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the EC50 with its CI; the curve's name is in All the details. The
     report keeps the full words. */
  function words(x, tr, plain) {
    const v = { y: x.y.name, dose: lower1(x.dose.name) }, e = x.e, range = (x.pr.checks || []).find(c => c.id === 'ec50_within_doses');
    if (e.reported) {
      const lead = x.rising ? tr('{y} rose with {dose}', v) : tr('{y} fell with {dose}', v);
      if (plain) return [R.sciLine(lead, tr('(EC50, the {dose} giving half of the full change: {e}{u}, {ci})', { dose: v.dose, e: sig(e.estimate), u: x.du, ci: ecCi(x, e, tr) }))];
      return [R.sciLine(lead, tr('(EC50 {e}{u}, {ci}; four-parameter logistic curve)', { e: sig(e.estimate), u: x.du, ci: ecCi(x, e, tr) }))];
    }
    const why = e.reason === 'ec50_outside_doses' && e.unreported && range && range.range ? tr('the fitted value, {e}{u}, lies outside the doses tested ({lo} to {hi}{u})', { e: sig(e.unreported.estimate), u: x.du, lo: sig(range.range[0]), hi: sig(range.range[1]) })
      : e.reason === 'ec50_not_pinned' ? tr('the data do not pin it down, so its 95% CI has no end on at least one side')
      : e.reason === 'curve_not_identifiable' ? tr('the data cannot tell the plateaus and the slope of the curve apart') : tr('the engine could not work it out');
    return [plain ? tr('No EC50 is reported for {y} against {dose}: {why}.', Object.assign({ why }, v)) : tr('No EC50 is reported for {y} against {dose}: {why} (four-parameter logistic curve).', Object.assign({ why }, v))];
  }
  /* the table: the two plateaus and the slope of the fitted curve */
  function tableData(x, tr) {
    const u = x.y.unit ? ' (' + x.y.unit + ')' : '', row = (name, k, d) => [name, num(x.est[k], d), num(x.se[k], d)];
    if (!x.est) return { head: [tr('Curve'), tr('Estimate'), tr('SE')], rows: [] };
    return { head: [tr('Curve'), tr('Estimate'), tr('SE')], rows: [row(tr('Plateau at low doses') + u, x.low, x.d), row(tr('Plateau at high doses') + u, x.high, x.d), row(tr('Slope (b)'), 'b', 2)] };
  }
  /* all: with the note that more than one fit was found (All the details and the report; the Result page keeps to the two checks) */
  function checkRows(x, tr, sym = s => s, all = true) {
    const cs = x.pr.checks || [], lof = cs.find(c => c.id === 'lack_of_fit'), sw = cs.find(c => c.id === 'residual_shape' || c.method === 'shapiro_wilk'), mn = cs.find(c => c.id === 'fit_minima'), rows = [];
    const P = c => tr('{P} = {p}', { P: sym('P'), p: x.pOf(c) });
    if (lof) rows.push([tr('Fit of the curve'), R.P.bound(!fin(lof.p) ? tr('not judged: no dose has more than one reading to judge it against')
      : (lof.outcome === 'lack_of_fit' ? tr('the curve does not follow the mean response at each dose, so its EC50 may mislead') : tr('the curve did not depart significantly from the mean response at each dose'))
        + ' (' + sym('F') + '(' + lof.df[0] + ', ' + lof.df[1] + ')' + NB + '=' + NB + num(lof.value, 2) + ', ' + P(lof) + ')')]);
    if (sw) rows.push([tr('Shape of the residuals'), R.P.bound(sw.outcome === 'not_run' ? tr('not judged: with {n} readings and 4 estimates they cannot be told from a normal distribution; at least {need} are needed', { n: sw.n, need: sw.needs })
      : fin(sw.value) ? (sw.outcome === 'no_departure' ? tr('consistent with a normal distribution') : tr('evidence that they depart from a normal distribution'))
        + ' (' + tr('Shapiro-Wilk') + ' ' + sym('W') + NB + '=' + NB + num(sw.value, 2) + ', ' + P(sw) + ')' : tr('not judged'))]);
    if (all && mn && mn.outcome === 'severalMinima') rows.push([tr('More than one fit'), tr('different starting values ended at different curves; the one closest to the data is reported')]);
    return rows;
  }
  /* the engine's check fixed in advance: the curve with the plateau c fixed at zero (three estimates) */
  function ll3Rows(x, tr) {
    const s = x.pr.sensitivity, r = s && s.id === 'll3_floor_zero' ? s.result : null, q = r && r.ec50;
    if (!r) return [];
    return [[tr('With the plateau c fixed at zero (three estimates)'), q && fin(q.estimate) ? tr('EC50 {e}{u}', { e: sig(q.estimate), u: x.du }) + (ecCi(x, q, tr) ? ', ' + ecCi(x, q, tr) : '') : tr('no EC50')]];
  }
  function estRows(x, tr) {
    const e = x.e, rows = [];
    if (e.reported) rows.push([tr('EC50'), sig(e.estimate) + x.du + ', ' + ecCi(x, e, tr)], [tr('Interval method'), tr('profile likelihood')]);
    else if (e.unreported && fin(e.unreported.estimate)) rows.push([tr('EC50, fitted but not reported'), sig(e.unreported.estimate) + x.du]);
    if (x.est) rows.push([tr('Plateau at low doses'), num(x.est[x.low], x.d) + ' (' + tr('SE') + ' ' + num(x.se[x.low], x.d) + ')'], [tr('Plateau at high doses'), num(x.est[x.high], x.d) + ' (' + tr('SE') + ' ' + num(x.se[x.high], x.d) + ')'],
      [tr('Slope (b)'), num(x.est.b, 2) + ' (' + tr('SE') + ' ' + num(x.se.b, 2) + ')']);
    if (fin(x.cv.sigma)) rows.push([tr('Residual SD'), num(x.cv.sigma, x.d) + ' (' + tr('{df} degrees of freedom', { df: x.cv.df }) + ')']);
    rows.push([tr('Curve'), tr('y = c + (d − c) / (1 + exp(b (ln x − ln EC50)))')]);
    return rows.concat(ll3Rows(x, tr));
  }

  /* ---------------- the figure: every reading against its dose (log scale), with the fitted curve and the EC50 ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', BLUE = '#0072B2';
  /* round numbers for an axis from lo to hi (about five of them) */
  function nice(lo, hi) {
    if (!(hi - lo > 1e-9 * Math.max(1, Math.abs(hi)))) { hi = lo + 1; lo -= 1; }   /* equal to rounding: one unit either side */
    const raw = (hi - lo) / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * p).find(s => s >= raw), a = Math.floor(lo / step) * step, out = [];
    for (let v = a, i = 0; v <= hi + step * 0.999 && i < 50; v += step, i++) out.push(Number(v.toPrecision(12)));   /* the cap: never runs away */
    return out;
  }
  const fitted = (est, dose) => est.c + (est.d - est.c) / (1 + Math.exp(est.b * (Math.log(dose) - Math.log(est.e))));
  function chart(x, tr) {
    const X0 = 78, X1 = 462, Y0 = 232, Y1 = 20, pos = x.pts.filter(p => p.x > 0).map(p => p.x), zero = x.pts.some(p => p.x === 0);
    if (!pos.length) return '';
    const lo = Math.floor(Math.log10(Math.min(...pos)) + 1e-9), hi = Math.ceil(Math.log10(Math.max(...pos)) - 1e-9), a = lo - (zero ? 1 : 0), b = Math.max(hi, lo + 1);
    const px = d => X0 + 14 + (X1 - X0 - 28) * ((d > 0 ? Math.log10(d) : a) - a) / (b - a);
    const line = x.shown ? Array.from({ length: 81 }, (_, i) => Math.pow(10, lo + (b - lo) * i / 80)).map(d => ({ d, y: fitted(x.est, d) })).filter(p => fin(p.y)) : [];
    const ys = x.pts.map(p => p.y).concat(line.map(p => p.y)), ticks = nice(Math.min(...ys), Math.max(...ys)), y0 = ticks[0], y1 = ticks[ticks.length - 1], py = v => Y0 - (Y0 - Y1) * (v - y0) / (y1 - y0);
    const T = (u, v, t, o) => '<text x="' + u.toFixed(1) + '" y="' + v.toFixed(1) + '" font-size="15" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
    const L = (u1, v1, u2, v2, o) => '<line x1="' + u1.toFixed(1) + '" y1="' + v1.toFixed(1) + '" x2="' + u2.toFixed(1) + '" y2="' + v2.toFixed(1) + '" stroke="' + INK + '" stroke-width="1.5"' + (o || '') + '/>';
    let s = L(X0, Y1 - 6, X0, Y0) + L(X0, Y0, X1, Y0);
    for (const t of ticks) s += L(X0 - 6, py(t), X0, py(t)) + T(X0 - 10, py(t) + 5, minus(String(t)), ' text-anchor="end"');
    for (let k = lo; k <= b; k++) s += L(px(Math.pow(10, k)), Y0, px(Math.pow(10, k)), Y0 + 6) + T(px(Math.pow(10, k)), Y0 + 22, minus(String(Number(Math.pow(10, k).toPrecision(1)))), ' text-anchor="middle"');
    if (zero) s += L(px(0), Y0, px(0), Y0 + 6) + T(px(0), Y0 + 22, '0', ' text-anchor="middle"') + L(px(0) + (px(Math.pow(10, lo)) - px(0)) / 2 - 5, Y0 + 5, px(0) + (px(Math.pow(10, lo)) - px(0)) / 2 + 1, Y0 - 5) + L(px(0) + (px(Math.pow(10, lo)) - px(0)) / 2 + 1, Y0 + 5, px(0) + (px(Math.pow(10, lo)) - px(0)) / 2 + 7, Y0 - 5);
    s += T((X0 + X1) / 2, Y0 + 46, cut(x.dose.full, 44), ' text-anchor="middle"') + '<text transform="translate(18 ' + ((Y0 + Y1) / 2).toFixed(1) + ') rotate(-90)" text-anchor="middle" font-size="15" fill="' + INK + '">' + esc(cut(x.y.full, 30)) + '</text>';
    if (x.e.reported) {
      const u = px(x.e.estimate), c0 = px(x.e.ci[0]), c1 = px(x.e.ci[1]);
      s += '<rect x="' + c0.toFixed(1) + '" y="' + Y1 + '" width="' + Math.max(0, c1 - c0).toFixed(1) + '" height="' + (Y0 - Y1) + '" fill="' + INK + '" fill-opacity="0.1" data-line="ec50-ci"/>' + L(u, Y1, u, Y0, ' stroke-dasharray="5 4" data-line="ec50"');
    }
    if (line.length) s += '<path d="' + line.map((p, i) => (i ? 'L' : 'M') + px(p.d).toFixed(1) + ' ' + py(p.y).toFixed(1)).join('') + '" fill="none" stroke="' + INK + '" stroke-width="2.2" data-line="curve"/>';
    s += x.pts.map(p => '<circle cx="' + px(p.x).toFixed(1) + '" cy="' + py(p.y).toFixed(1) + '" r="5" fill="' + BLUE + '" fill-opacity="0.75" stroke="#fff" stroke-width="1"/>').join('');
    return '<svg viewBox="0 0 480 290" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('{y} against {dose}, with the fitted curve', { y: x.y.name, dose: lower1(x.dose.name) })) + '">' + s + '</svg>';
  }
  const caption = (x, tr, many, one) => tr('{y} against {dose}, on a log scale (n = {n} {many}). Each dot is one {one}.', { y: x.y.full, dose: lower1(x.dose.full), n: x.n, many, one })
    + (x.shown ? ' ' + tr('Line: the fitted four-parameter logistic curve.') : '') + (x.e.reported ? ' ' + tr('Dashed line: the EC50; shaded: its 95% CI.') : '');
  function figure(x, kit, s) {
    const { el, tr } = kit, svg = chart(x, tr);
    if (!svg) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-dose-above-zero', tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr, s.many, s.one)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
  const points = g => (Array.isArray(g) && g.length === 2 ? g[0].values.map((d, i) => ({ x: d, y: g[1].values[i] })).filter(p => fin(p.x) && fin(p.y)) : []);
  const ofPage = p => { const R0 = p.result, D = R0.data; return facts(R0.primary.result, split(D.groupCol), split(D.measureCol), D.decimals, points(D.groups), pPage); };
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map(c => el('td', { text: c }))))));
  function view(p, kit) {
    const { el, tr } = kit, x = ofPage(p), cs = checkRows(x, tr, undefined, false), t = tableData(x, tr);
    return { words: words(x, tr, true), table: el('div', { class: 'rbody' }, t.rows.length ? tableEl(el, t) : null, cs.length ? el('h3', { class: 'checks', text: tr('Checks') }) : null, ...cs.map(([k, v]) => el('p', { class: 'rcheck' }, el('b', { text: k + ': ' }), v + '.'))),
      figure: figure(x, kit, kit.PL().subj(p.plan.answers)) };
  }
  const doseTable = (x, tr) => ({ head: [x.dose.full, 'n', tr('Mean'), tr('SD')], rows: x.pr.doses.map(q => [sig(q.dose), String(q.n), num(q.mean, x.d), fin(q.sd) ? num(q.sd, x.d) : '']) });
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = ofPage(p), s = kit.PL().subj(p.plan.answers);
    const data = [el('h3', { text: tr('Response at each dose') }), tableEl(el, doseTable(x, tr))];
    const test = [el('h3', { text: tr('Curve') }), kv([[tr('Model'), tr('Four-parameter logistic curve, fitted by least squares; no test')]]),
      el('h3', { text: tr('Estimate') }), kv(estRows(x, tr)), ...(checkRows(x, tr).length ? [el('h3', { text: tr('Checks') }), kv(checkRows(x, tr))] : [])];
    return { data, test, analysed: trn(x.n, '1 {one}', '{n} {many}', { one: s.one, many: s.many }) };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  const mark = s => '\u0001' + s + '\u0002';
  const italic = s => String(s).split(/\u0001([^\u0002]*)\u0002/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  const cap1 = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  /* the names of the two columns in the report: the dose is the plan's factor (its unit from the datasheet), the response its measure */
  const names = (plan, m, tr) => { const f = plan.factor || {}, d = cap1(f.one || tr('dose')); return [{ name: d, unit: f.unit || '', full: f.unit ? d + ' (' + f.unit + ')' : d }, { name: m.name, unit: m.unit || '', full: m.unit ? m.name + ' (' + m.unit + ')' : m.name }]; };
  function ofReport(c, kit) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !pr.curve) return null;
    const [dose, y] = names(c.plan, m, kit.tr), x = facts(pr, dose, y, m.decimals, points(r.input.groups), t => kit.fmtP(t.p));
    return Object.assign(x, { m, r, left: r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0 });
  }
  const leftWords = (k, c, tr) => (k === 1 ? tr('1 {one} was left out because its dose or its response was missing.', { one: c.one }) : tr('{n} {many} were left out because a dose or a response was missing.', { n: k, many: c.many }));
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the four-parameter logistic curve'), testName: tr('Four-parameter logistic curve'), units: prim && prim.counts && fin(prim.counts.total) ? prim.counts.total : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow: (c, nP, { tr }) => tr('A four-parameter logistic curve (two plateaus, a slope and the EC50), fitted by least squares; the EC50 has a 95% profile-likelihood CI. No test is made. The EC50 is reported only when both ends of its interval are found and it lies inside the doses tested'),
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    how(c, kit) {
      const { tr } = kit, x = ofReport(c, kit); if (!x) return null;
      return { question: tr('Which {dose} gives half of the full change in {y}', { dose: lower1(x.dose.name), y: lower1(x.y.name) }),
        unit: [tr('Doses and unit'), tr('{k} doses, {n} {many} in all, one reading of {y} each.', { k: x.pr.doses.length, n: x.n, many: c.many, y: lower1(x.y.name) }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    /* Figure 1 for the screen, A4 and Word: the Result page's curve */
    draw(c, pageW, kit) {
      const { tr } = kit, m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !pr.curve) return { ok: false, reason: tr('no figure is drawn for this test') };
      const [dose, y] = names(c.plan, m, tr), svg = chart(facts(pr, dose, y, m.decimals, points(r.input.groups), () => ''), tr), w = Math.min(pageW, 120), h = Math.round(w * 290 / 480 * 10) / 10;
      return svg ? { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } } : { ok: false, reason: tr('no dose above zero') };
    },
    section(id, c, kit) {
      const { tr, row, cap } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'methods') {
        const pl = c.plan, who = c.who, n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', k: x.pr.doses.length, y: x.y.name };
        const first = kit.rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied, at {k} doses. {y} was measured on each.' : pl.latin ? '{n} {who} ({latin}) were studied, at {k} doses. {y} was measured on each.'
          : c.data.ids ? '{n} {who} ({ids}) were studied, at {k} doses. {y} was measured on each.' : '{n} {who} were studied, at {k} doses. {y} was measured on each.', v);
        const unitS = c.alone ? tr('Each {one} was {kept} alone, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : tr('The analysis treated each row as an independent observation. Check that the rows represent separate experimental units.');
        const used = n > x.n ? tr('{used} of {all} {many} had a dose and a response and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many }) : tr('All {n} {many} had a dose and a response and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t = tableData(x, tr), w = words(x, tr);
        const n = x.left ? tr('{n} {many} were analysed; {left}', { n: x.n, many: c.many, left: leftWords(x.left, c, tr) }) : tr('{n} {many} were analysed.', { n: x.n, many: c.many });
        return { id: 'results', heading: tr('Results'), tables: t.rows.length ? [{ columns: t.head, rows: t.rows }] : [], paragraphs: [[...w, n].join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: caption(x, tr, c.many, c.one) };
      if (id === 'checks') {
        const marked = (Array.isArray(c.data.leftOut) ? c.data.leftOut : []).map(q => tr('{id}: left out, because {why}', { id: q.id || tr('not known'), why: R.reasonOf(q.reason, tr) }));
        const missing = !x.left && !marked.length ? tr('None: all {n} {many} have a dose and a response, and all were used', { n: x.n, many: c.many })
          : [x.left ? cap(leftWords(x.left, c, tr)) : '', marked.join('; ') + (marked.length ? '.' : ''), tr('The analysis used the {n} {many} that remain; nothing was filled in or estimated', { n: x.n, many: c.many })].filter(Boolean).join(' ');
        return { id: 'checks', heading: tr('Assumption checks and what was found'), rows: [
          row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
            : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one })),
          ...checkRows(x, tr, mark).map(([k, v]) => row(k, italic(kit.bound(cap(v))))), row(tr('Missing values'), missing)] };
      }
      if (id === 'effect') return { id: 'effect', heading: tr('Effect sizes'), rows: estRows(x, tr).map(([k, v]) => row(k, v)) };
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with a dose and a response analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  R.register({ id: 'fourpl', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, planWords, planCompares, planCount, plannedAs, gather, screen, report, chart, facts });   /* chart and facts: the dose-response figure the field-trial dose-response screen draws too (families/curveforms.js) */
})(typeof window !== 'undefined' ? window : globalThis);

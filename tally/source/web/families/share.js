// The share family (job binomial-chisq, stage 2a, 30 Nov 2026): the exact binomial test of one yes/no column against the share
// expected before the data (the question flow's n_share, "Do you expect a set share of {subjects} for {measure}?", kept by qflow.js
// as choice.expectedParts, yes first, and given to the engine by the hand-over as options.value = parts[0] / sum). Input kind 'one':
// the hand-over gives { successes, trials }, a blank answer left out and counted, never read as a no. Numbers come only from the engine
// (A.binomial, engine/results/basic.mjs): the headline P is the central exact P, which never conflicts with the Clopper-Pearson 95%
// interval shown beside it (Fay 2010, The R Journal 2(1):53-58); the minimum-likelihood P and the Wilson interval are in All the
// details (tally/docs/research/2026-11-30-binomial-chisqgof-best-practice.md, decisions 2, 3 and 5). The figure: the share with its
// 95% CI and a dashed line at the expected share, drawn here as an SVG string (every name from a file escaped).
// Stage 2b (30 Nov 2026): the chi-square goodness-of-fit test (chisqgof) of one category column against expected parts such as
// 9 : 3 : 3 : 1. The "You chose" page pairs each kind found in the file with its part, one labelled row each (research decision 1):
// the share typed in the questions fills the rows in the order shown and can be edited; a kind absent from the file is added with a
// count of 0, never dropped. The pairs are kept as choice.expectedMatch [{ name, part }] (new field, rule 8) and given to the hand-over
// as options.expected and options.levels; the hand-over's note counts_in_the_order names the engine's groups (category_1...). The
// headline P is the exact multinomial P when an expected count is under 5 (decision 4), else the chi-square P; Cohen's w with its
// interval. No interval per kind, no adjusted residuals and no benchmarks for w (unverified, decisions 7 and 8).
// The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const NB = ' ';
  const TESTS = { binomial: { input: { kind: 'one' }, extra: [], report: true }, chisqgof: { input: { kind: 'one' }, extra: [], report: true } };
  const NAMES = { binomial: 'Exact binomial test', chisqgof: 'Chi-square goodness-of-fit test' };
  /* the name the question flow's chooser gives the test it runs exactly as chosen (tools/session-tester/observed.js, route 'share') */
  const CHOSEN = { binomial: ['The exact binomial test against the expected share'], chisqgof: ['The chi-square goodness-of-fit test against the expected shares'] };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isCount = v => Number.isInteger(v) && v >= 0;
  /* two parts above zero, yes first (qflow.js chosen: expectedParts) */
  const twoParts = ps => Array.isArray(ps) && ps.length === 2 && ps.every(v => fin(v) && v > 0);
  /* two or more parts above zero (the chi-square goodness-of-fit test) */
  const someParts = ps => Array.isArray(ps) && ps.length >= 2 && ps.every(v => fin(v) && v > 0);
  /* a kept pairing (choice.expectedMatch): two or more kinds, each named once, each with a part above zero */
  const goodMatch = m => Array.isArray(m) && m.length >= 2 && m.every(q => q && typeof q.name === 'string' && q.name.trim() && fin(q.part) && q.part > 0)
    && new Set(m.map(q => norm(q.name))).size === m.length;

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    return { primary: await call(A, id, input, options), robustness: [], power: { test: 'power', result: null, reason: 'not_run_for_counts' }, means: [] };
  }
  const fits = (id, input) => (!input || typeof input !== 'object' || Array.isArray(input) ? 'test_not_in_adapter'
    : id === 'chisqgof' ? (Array.isArray(input.counts) && input.counts.length >= 2 && input.counts.every(isCount) ? null : 'test_not_in_adapter')
    : !isCount(input.successes) || !isCount(input.trials) || input.successes > input.trials ? 'test_not_in_adapter' : null);
  /* what the adapter's result keeps of the hand-over's input: the counts; no group of values */
  const input = b => ({ groups: [], missing: [], counts: Array.isArray(b.input.counts) ? { kinds: b.input.counts.slice() } : { yes: b.input.successes, n: b.input.trials } });
  /* the plan (plan.js): one yes/no column against the share typed in the questions, two parts, nothing added to the test */
  const plans = c => (c.id === 'binomial' ? twoParts(c.expectedParts) : c.id === 'chisqgof' && someParts(c.expectedParts)) && !c.summary && !c.start && !(Array.isArray(c.blocks) ? c.blocks.length : c.blocks)
    && !c.sexWithin && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && !c.log;
  const named = id => (CHOSEN[id] || []).slice();
  const planWords = (id, o, tr) => (id === 'binomial' ? tr('Exact binomial test against the expected share, two-sided') : id === 'chisqgof' ? tr('Chi-square goodness-of-fit test against the expected shares') : '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'chisqgof' ? { level: tr('Significance level {a}, one test of the shares', { a: alpha }), comparisons: tr('One test of the shares') }
    : { level: tr('Significance level {a}, one test of the share', { a: alpha }), comparisons: tr('One test of the share') });
  const perUnit = () => 1;
  /* the engine's own record is the plan's: its level, two-sided, the central exact P, against the expected share */
  /* the chi-square goodness-of-fit test: its level, two-sided, the chi-square or (an expected count under 5) the exact multinomial P, Cohen's w */
  const plannedAs = (an, pr) => !!pr && !!pr.test && pr.test.alpha === an.alpha && pr.test.sided === 'two' && (pr.analysis === 'chisqgof'
    ? ['chi_square', 'exact_multinomial'].includes(pr.test.method) && !!pr.effect && pr.effect.kind === 'cohens_w'
    : pr.test.method === 'exact_central' && !!pr.effect && Array.isArray(pr.effect.of) && pr.effect.of[1] === 'expected_share' && fin(pr.effect.expected));
  /* the options for the hand-over (result.js run, report-page.js oneInputs): the expected share from the plan's parts */
  /* the parts of a sealed plan (plan-seal.js keeps the answers as they were sealed), or null: they fix the parts used (fix round, 30 Nov 2026) */
  function sealedParts(sealed) {
    const c = sealed && sealed.record && sealed.record.answers && sealed.record.answers.flow && sealed.record.answers.flow.choice;
    return c && someParts(c.expectedParts) ? c.expectedParts.slice() : null;
  }
  /* the same share: the parts as shares, in any order (ordered: in this order) */
  const shares = ps => ps.map(v => v / ps.reduce((a, b) => a + b, 0));
  const sameShare = (a, b, ordered) => someParts(a) && someParts(b) && a.length === b.length
    && ((x, y) => x.every((v, i) => Math.abs(v - y[i]) < 1e-9))(ordered ? shares(a) : shares(a).sort((u, v) => u - v), ordered ? shares(b) : shares(b).sort((u, v) => u - v));
  function buildOptions(p) {
    const ch = p && p.plan && p.plan.answers && p.plan.answers.flow && p.plan.answers.flow.choice, ps = ch && ch.id === 'binomial' ? ch.expectedParts : null, sp = sealedParts(p && p.plan && p.plan.sealed);
    const seal = sp ? { sealedParts: sp } : {};
    /* the chi-square goodness-of-fit test: the kinds and their parts as paired on the "You chose" page, in the order shown */
    if (ch && ch.id === 'chisqgof') return goodMatch(ch.expectedMatch) ? Object.assign({ expected: ch.expectedMatch.map(q => q.part), levels: ch.expectedMatch.map(q => norm(q.name)) }, seal) : {};
    return twoParts(ps) ? Object.assign({ value: ps[0] / (ps[0] + ps[1]) }, seal) : {};
  }

  /* ---------------- words and numbers ---------------- */
  const pc = v => (fin(v) ? (v * 100).toFixed(1) : '');
  const part = v => String(Number(v.toPrecision(6)));
  const pcShort = v => String(Number((v * 100).toFixed(1)));
  /* the parts the engine ran with: the hand-over's note when its share is the engine's, else none */
  function partsOf(notes, p0) {
    const n = (Array.isArray(notes) ? notes : []).find(x => x && x.code === 'expected_share_parts');
    return n && twoParts(n.value) && Math.abs(n.value[0] / (n.value[0] + n.value[1]) - p0) < 1e-12 ? n.value : null;
  }
  /* "75% (3 to 1)", or "75%" when the parts are not known */
  const expWords = (p0, ps, tr) => (ps ? tr('{e}% ({a} to {b})', { e: pcShort(p0), a: part(ps[0]), b: part(ps[1]) }) : pcShort(p0) + '%');
  /* "yes 3, no 1 (75%)" */
  const expLong = (p0, ps, tr) => (ps ? tr('yes {a}, no {b} ({e}%)', { a: part(ps[0]), b: part(ps[1]), e: pcShort(p0) }) : tr('{e}% yes', { e: pcShort(p0) }));
  const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const low = s => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  /* the facts of an engine result pr, the same for the page and the report */
  /* independence is said to hold only when it was checked: the units kept alone and each unit's code given once (the hand-over's note
     unit_codes_unique); otherwise the advice (research decision 5, Lazic 2010), the same on the page and in the report */
  const checkedOnce = (alone, notes) => !!alone && (Array.isArray(notes) ? notes : []).some(q => q && q.code === 'unit_codes_unique');
  const advice = (one, tr) => tr('Each count must be one independent {one}. Repeated counts of the same {one} are not independent: count each {one} once, or use a method that allows for {one}.', { one });
  /* the unit's word for n of them: "1 larva", "2 larvae" */
  const units = (n, one, many) => (n === 1 && one ? one : many);
  function mk(pr, m, many, one, notes, left, alone) {
    const p0 = pr.effect.expected, ps = partsOf(notes, p0), t = pr.test, sm = (pr.checks || []).find(c => c.id === 'smallest_possible_p');
    return { pr, m, many, one, p0, ps, t, k: pr.counts.byGroup[0], n: pr.counts.total, est: pr.proportion.estimate, ci: pr.proportion.ci, wil: pr.proportion.wilson && pr.proportion.wilson.ci,
      d: pr.effect.estimate, dci: pr.effect.ci, alpha: t.alpha || 0.05, sm, left: isCount(left) ? left : 0, checked: checkedOnce(alone, notes) };
  }
  /* the sentence: the conclusion first, then the count, the share and its 95% CI, the test and its P (pt: P as the page or the report writes it) */
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the count and share with its CI and P; the test's name and χ² are in
     All the details. The report keeps the full words. */
  function sentence(x, tr, pt, plain) {
    const sig = x.t.p < x.alpha, v = { m: x.m, many: units(x.n, x.one, x.many), e: expWords(x.p0, x.ps, tr) };
    const lead = sig && x.d < 0 ? tr('The proportion of {many} classed as {m} was lower than the expected {e}', v) : sig && x.d > 0 ? tr('The proportion of {many} classed as {m} was higher than the expected {e}', v) : tr('The proportion of {many} classed as {m} did not differ significantly from the expected {e}', v);
    if (plain) return R.P.bound(lead + ' ' + tr('({k}/{n} {many}, {s}%, 95% CI {lo}% to {hi}%; P = {p}).', { k: x.k, n: x.n, many: units(x.n, x.one, x.many), s: pc(x.est), lo: pc(x.ci[0]), hi: pc(x.ci[1]), p: pt }));
    return R.P.bound(lead + ' ' + tr('({k}/{n} {many}, {s}%, 95% CI {lo}% to {hi}%; exact binomial test, P = {p}).', { k: x.k, n: x.n, many: units(x.n, x.one, x.many), s: pc(x.est), lo: pc(x.ci[0]), hi: pc(x.ci[1]), p: pt }));
  }
  /* the checks, one line each: [label, words] */
  function checkLines(x, tr) {
    const ind = x.checked ? tr('each {one} counted once, so each count is one independent {one}.', { one: x.one }) : low(advice(x.one, tr));
    const out = [[tr('Independence:'), ind], [tr('Counts:'), tr('no minimum needed for an exact test.')]];
    if (x.sm && x.sm.outcome === 'cannot_reach_alpha') out.push([tr('Smallest possible P:'), tr('with {n} {many}, no result could reach P below {a}.', { n: x.n, many: units(x.n, x.one, x.many), a: x.alpha })]);
    return out;
  }
  /* the table: {measure} | Count | Share (%) | Expected (%), one row for yes and one for no */
  function tableData(x, tr) {
    return { head: [cap(x.m), tr('Count'), tr('Share (%)'), tr('Expected (%)')],
      rows: [[tr('Yes'), String(x.k), pc(x.est), pc(x.p0)], [tr('No'), String(x.n - x.k), pc(1 - x.est), pc(1 - x.p0)]] };
  }
  const elTable = ({ head, rows }, el) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, head.map(t => el('th', { text: t })))),
    el('tbody', {}, rows.map(r => el('tr', {}, r.map(t => el('td', { text: t }))))));
  /* the estimates of All the details and the report's effect sizes: [label, value] */
  function estimates(x, tr) {
    const to = tr('to');
    return [[tr('Share with a yes (%)'), tr('{s}, 95% CI {lo} {to} {hi}', { s: pc(x.est), lo: pc(x.ci[0]), hi: pc(x.ci[1]), to })],
      [tr('Difference from the expected share (percentage points)'), tr('{d}, 95% CI {lo} {to} {hi}', { d: pc(x.d), lo: pc(x.dci[0]), hi: pc(x.dci[1]), to })]];
  }

  /* ---------------- the figure: the share with its 95% CI, the expected share as a dashed line ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', BLUE = '#0072B2';
  const TX = (x, y, t, o) => `<text x="${x}" y="${y}" font-size="17" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const L = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1.5"/>`;
  function chart(x, tr) {
    const X0 = 78, X1 = 260, Y0 = 236, Y1 = 22, y = v => (Y0 - (Y0 - Y1) * v).toFixed(1), u = (X0 + X1) / 2;
    const yTitle = tr('{m}: yes (%)', { m: cap(x.m) });
    let s = [0, 25, 50, 75, 100].map(t => L(72, y(t / 100), X0, y(t / 100)) + TX(68, +y(t / 100) + 6, t, ' text-anchor="end"')).join('')
      + L(X0, 16, X0, Y0) + L(X0, Y0, X1, Y0) + `<text transform="translate(18 129) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(cut(yTitle, 30))}</text>`;
    s += `<line x1="${X0}" y1="${y(x.p0)}" x2="${X1}" y2="${y(x.p0)}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 5"/>`;
    s += `<path d="M${u - 10} ${y(x.ci[0])}H${u + 10}M${u} ${y(x.ci[0])}V${y(x.ci[1])}M${u - 10} ${y(x.ci[1])}H${u + 10}" stroke="${INK}" stroke-width="2.2" fill="none"/>`
      + `<circle cx="${u}" cy="${y(x.est)}" r="8" fill="${BLUE}" stroke="#fff" stroke-width="1.4"/>`;
    const label = tr('Share of {many} with a yes for {m} (%), with 95% CI, and the expected share', { many: x.many, m: low(x.m) });
    return `<svg viewBox="0 0 280 260" font-family="Lexend,sans-serif" role="img" aria-label="${esc(label)}">${s}</svg>`;
  }
  const caption = (x, tr) => tr('Share of {many} with a yes for {m} (%; n = {n} {nmany}). The point is the share and the bars its 95% CI; the dashed line is the expected share, {e}.',
    { many: x.many, m: low(x.m), n: x.n, nmany: units(x.n, x.one, x.many), e: expWords(x.p0, x.ps, tr) });

  /* ---------------- the datasheet: one yes/no column ---------------- */
  const norm = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');   /* as the hand-over names the column (handover.js norm) */
  function gather({ t, X, a, labels, sealed }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named0 = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named0 ? { measure: named0 } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const v = cell(y, r), mk0 = X.mark(t, r, y) || (id >= 0 ? X.mark(t, r, id) : null);
      if (!v && !mk0 && !(id >= 0 && cell(id, r))) continue;
      const lab = (labels.sheet.left || []).find(q => q.row === r && (q.col === undefined || q.col === y || (id >= 0 && q.col === id)));
      const mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: '', value: v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const head = X.header(t, y), ch = a.flow && a.flow.choice;
    const others = named0 && norm(t.cols[y].name) === norm(named0) ? [] : (w.measures || []).filter(j => j !== y).map(j => t.cols[j].name);
    const d = { sheet: { cols, labels }, rows, order: [norm(t.cols[y].name)], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: 0, others, holder: '', parts: ch && (ch.id === 'chisqgof' ? someParts : twoParts)(ch.expectedParts) ? ch.expectedParts.slice() : null };
    d.sealedParts = sealedParts(sealed);
    if (ch && ch.id === 'chisqgof') Object.assign(d, kindsOf(rows, (labels.cols || [])[y], ch, d.sealedParts));
    return d;
  }
  /* the kinds of one category column (the column's own order when its label gives one, else as they first appear) with their counts,
     and the pairing with the parts: the one kept (choice.expectedMatch), with any new kind of the file added without a part; else the
     share typed in the questions, in the order shown, when it has one part per kind */
  function kindsOf(rows, lab, ch, sealedPs) {
    const live = rows.filter(r => !r.mark && r.value !== '').map(r => norm(r.value)), own = lab && Array.isArray(lab.order) ? lab.order.map(norm).filter(Boolean) : [];
    const kinds = [...new Set(own.concat(live))], count = k => live.filter(v => v === k).length;
    const kept = Array.isArray(ch.expectedMatch) ? ch.expectedMatch.filter(q => q && typeof q.name === 'string' && norm(q.name)) : [];
    let pairs, kept1 = false;
    if (kept.length) {
      kept1 = true;
      pairs = kept.map(q => ({ name: norm(q.name), part: fin(q.part) && q.part > 0 ? q.part : null })).filter((q, i, a) => a.findIndex(z => z.name === q.name) === i);
      kinds.filter(k => !pairs.some(q => q.name === k)).forEach(k => pairs.push({ name: k, part: null }));
    } else {
      const ps0 = sealedPs || ch.expectedParts, ps = someParts(ps0) && ps0.length === kinds.length ? ps0 : null;
      pairs = kinds.map((k, i) => ({ name: k, part: ps ? ps[i] : null }));
    }
    pairs.forEach(q => { q.n = count(q.name); q.added = !kinds.includes(q.name); });
    /* byOrder: the parts were filled in the order the kinds first appear and the user has not changed them since */
    return { kinds, pairs, kept: kept1, byOrder: kept1 ? ch.expectedMatchByOrder === true : pairs.length >= 2 && pairs.every(q => q.part !== null) };
  }
  const paired = d => d.pairs.length >= 2 && d.pairs.every(q => q.part !== null);
  /* "9 : 3 : 3 : 1"; parts that add up to 100 are per cents: "50% : 25% : 25%" */
  const ratio = ps => (Math.abs(ps.reduce((a, b) => a + b, 0) - 100) < 1e-9 ? ps.map(v => part(v) + '%') : ps.map(part)).join(' : ');
  /* a typed share for the rows: "9:3:3:1", "9, 3, 3, 1", "9 3 3 1" or per cents "50%, 25%, 25%" (which must add up to 100) */
  function readRatio(t, tr) {
    const bits = String(t == null ? '' : t).trim().split(/\s*(?::|;|,|\bto\b|\s)\s*/i).filter(Boolean);
    if (bits.length < 2) return { ok: false, why: tr('Type the share as parts, like 9 : 3 : 3 : 1.') };
    const pct = bits.some(b => /%$/.test(b));
    if (pct && !bits.every(b => /%$/.test(b))) return { ok: false, why: tr('Type every part in per cent, or none.') };
    const ps = bits.map(b => (/^\d+(\.\d+)?%?$/.test(b) ? Number(b.replace('%', '')) : NaN));
    if (!ps.every(v => fin(v) && v > 0 && v < 1e6)) return { ok: false, why: tr('Every part must be a number above 0.') };
    if (pct) { const sum = ps.reduce((a, b) => a + b, 0); if (Math.abs(sum - 100) > 0.01) return { ok: false, why: tr('The per cents add up to {s}, not 100.', { s: String(Number(sum.toFixed(2))) }) }; }
    return { ok: true, parts: ps };
  }
  /* the rows as kept: [{ name, part }] in the order shown */
  const keep = pairs => pairs.map(q => ({ name: q.name, part: q.part }));
  /* the pairing on the "You chose" page: the share box, one row per kind with its count and part, "Add a kind with none".
     save(fields) keeps the fields on the plan's choice and draws the page again; hold(fields) keeps them without drawing (the share
     typed in the questions, filled in the order shown, is kept so that the run and the report use exactly what is shown) */
  function pairingNode(d, { el, tr, trn }, save, hold) {
    if (!d.kept && paired(d)) hold({ expectedMatch: keep(d.pairs), expectedMatchByOrder: true });
    const m = low(d.measure || colName(d.measureCol)), err = el('p', { class: 'qerr', role: 'alert' }), say = t => { err.textContent = t; }, locked = !!d.sealedParts;
    /* what the user changed: kept; with no sealed plan the plan's share follows the parts (a draft plan), so the plan and the run agree */
    const put = mt => save(Object.assign({ expectedMatch: mt, expectedMatchByOrder: false }, !locked && mt.length >= 2 && mt.every(q => q.part !== null) ? { expectedParts: mt.map(q => q.part) } : {}));
    const box = el('input', { type: 'text', size: '24', maxlength: '60', 'aria-label': tr('Expected share'), value: paired(d) ? d.pairs.map(q => part(q.part)).join(' : ') : d.parts ? d.parts.map(part).join(' : ') : '',
      onchange: e => {
        const r = readRatio(e.currentTarget.value, tr); if (!r.ok) return say(r.why);
        if (r.parts.length !== d.pairs.length) return say(tr('The table has {n} kinds of {m}; the share you typed has {p} parts.', { n: d.pairs.length, m, p: r.parts.length }));
        if (locked && !sameShare(r.parts, d.sealedParts)) return say(tr('Your sealed plan has the parts {e}: type them in the order of the kinds.', { e: ratio(d.sealedParts) }));
        put(d.pairs.map((q, i) => ({ name: q.name, part: r.parts[i] })));
      } });
    /* a sealed plan's parts are fixed: the boxes are shown locked, and the share box only puts them in another order */
    const partBox = (q, i) => el('input', { type: 'text', size: '6', maxlength: '12', 'aria-label': tr('Expected part for {k}', { k: q.name }), value: q.part === null ? '' : part(q.part), readonly: locked ? true : null,
      onchange: e => { if (locked) return;
        const v = String(e.currentTarget.value).trim(), x = /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
        if (!(fin(x) && x > 0 && x < 1e6)) return say(tr('Every part must be a number above 0.'));
        put(d.pairs.map((z, j) => ({ name: z.name, part: j === i ? x : z.part })));
      } });
    const rows = d.pairs.map((q, i) => el('tr', {}, el('td', { text: q.name }), el('td', { text: String(q.n) }), el('td', {}, partBox(q, i)),
      el('td', {}, q.added ? el('button', { type: 'button', class: 'lnk', text: tr('Remove'), onclick: () => put(keep(d.pairs.filter((z, j) => j !== i))) }) : null)));
    const name = el('input', { type: 'text', size: '16', maxlength: '40', 'aria-label': tr('Name of the kind') });
    const add = () => {
      const v = norm(name.value || ''); if (!v) return say(tr('Type the name of the kind first.'));
      const same = d.pairs.find(q => q.name.toLowerCase() === v.toLowerCase()); if (same) return say(tr('{k} is already in the table.', { k: same.name }));
      put(keep(d.pairs).concat([{ name: v, part: null }]));
    };
    return el('div', { class: 'pairing' },
      el('label', {}, el('span', { text: tr('Expected share') }), ' ', box),
      /* filled by order of appearance and not yet looked at: one line (fix round: C, A, B against 2:1:1 typed as A:B:C gives another test) */
      d.byOrder ? el('p', { class: 'pairnote', text: tr('Filled in the order the kinds first appear in your datasheet: check that each kind has its own part.') }) : null,
      el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [cap(m), tr('Count'), tr('Expected part'), ''].map(t => el('th', { text: t })))), el('tbody', {}, rows)),
      el('p', {}, name, ' ', el('button', { type: 'button', class: 'lnk', text: tr('Add a kind with none'), onclick: add })),
      err);
  }
  const YN = /^(yes|no|1|0|true|false)$/i;
  /* the pages before the run: the card, the data and the conditions of the test; one answer per unit, or the test is not run */
  function screen(d, an, kit) {
    if (d.pairs) return screenGof(d, an, kit);
    const { tr, trn, PL } = kit;
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const blank = d.rows.filter(r => !r.mark && r.value === '').length, ids = live.map(r => r.id), s = PL().subj({}), ps = d.parts;
    return { card: tr('Compare with an expected share'), title: tr('Compare with an expected share'),
      heads: [tr('Column'), tr('Answers'), tr('Expected share'), tr('Left out or died')],
      cells: [d.measureCol, String(live.length), ps ? expLong(ps[0] / (ps[0] + ps[1]), ps, tr) : tr('Not set'),
        [blank ? trn(blank, '1 without an answer', '{n} without an answer') : '', out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[new Set(ids).size === ids.length, tr('One answer per {one}', { one: s.one })], [live.length >= 1, tr('At least one answer')], [live.length > 0 && live.every(r => YN.test(r.value)), tr('Answers yes or no')],
        planTick(d, ps, true, tr)] };
  }

  /* the condition "Expected share set in your plan": ticked only when the parts used are the plan's (the sealed plan's when sealed;
     ordered for yes and no); with no parts yet used, when the plan has a share */
  function planTick(d, used, ordered, tr) {
    const plan = d.sealedParts || d.parts;
    if (!plan) return [false, tr('No expected share in your plan')];
    return used && !sameShare(used, plan, ordered) ? [false, d.sealedParts ? tr('Expected share not that of your sealed plan') : tr('Expected share not that of your plan')] : [true, tr('Expected share set in your plan')];
  }
  /* the chi-square goodness-of-fit test before the run: the data, the conditions and the pairing (more) */
  function screenGof(d, an, kit) {
    const { tr, trn, PL } = kit, live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const blank = d.rows.filter(r => !r.mark && r.value === '').length, ids = live.map(r => r.id), s = PL().subj({}), m = low(d.measure || colName(d.measureCol)), ok = paired(d);
    const off = !d.kept && d.parts && d.parts.length !== d.kinds.length;
    return { card: tr('Compare with expected shares'), title: tr('Compare with expected shares'),
      heads: [tr('Column'), tr('Answers'), tr('Expected share'), tr('Left out or died')],
      cells: [d.measureCol, String(live.length), ok ? ratio(d.pairs.map(q => q.part)) : d.parts ? ratio(d.parts) : tr('Not set'),
        [blank ? trn(blank, '1 without an answer', '{n} without an answer') : '', out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[new Set(ids).size === ids.length, tr('One answer per {one}', { one: s.one })], [live.length >= 1, tr('At least one answer')],
        [ok, off ? trn(d.kinds.length, 'Your datasheet has 1 kind of {m}; the share you typed has {p} parts.', 'Your datasheet has {n} kinds of {m}; the share you typed has {p} parts.', { m, p: d.parts.length })
          : tr('An expected part for each kind')],
        planTick(d, ok ? d.pairs.map(q => q.part) : null, false, tr)],
      more: (save, hold) => pairingNode(d, kit, save, hold) };
  }

  /* ---------------- the Result page ---------------- */
  function facts(p, kit) {
    const Rs = p.result, D = Rs.data, s = kit.PL().subj(p.plan.answers), h = Rs.handover || {};
    return mk(Rs.primary.result, D.measure || colName(D.measureCol), s.many, s.one, h.notes, h.unit && h.unit.leftMissing, p.plan.answers && p.plan.answers.share === 'no');
  }
  const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
  function view(p, kit) {
    if (isGof(p.result.primary.result)) return viewGof(p, kit);
    const { el, tr } = kit, x = facts(p, kit);
    const lines = checkLines(x, tr).map(([b, t]) => el('li', {}, el('b', { text: b }), ' ' + t));
    return { words: [sentence(x, tr, pPage(x.t), true)], table: el('div', {}, elTable(tableData(x, tr), el), el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, lines)),
      figure: el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chart(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), caption(x, tr)),
        kit.editLink()) };
  }

  /* ---------------- All the details ---------------- */
  function details(p, kit) {
    if (isGof(p.result.primary.result)) return detailsGof(p, kit);
    const { el, tr, kv } = kit, x = facts(p, kit), to = tr('to');
    const data = [el('h3', { text: tr('Counts') }),
      kv([[tr('Yes'), String(x.k)], [tr('No'), String(x.n - x.k)], [tr('No answer'), x.left ? tr('{n} left out, not counted as zero', { n: x.left }) : tr('None')]])];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), tr('Exact binomial test, two-sided')], [tr('Expected share'), expLong(x.p0, x.ps, tr)], [tr('P value'), pPage(x.t)],
        [tr('P value (minimum-likelihood method)'), R.P.text(x.t.pMinlike, x.t.pMinlikeShown)],
        [tr('Significance level'), String(x.alpha)],
        [tr('Method'), tr('Central P (twice the smaller one-sided P); Clopper-Pearson interval')]]),
      el('h3', { text: tr('Estimate') }),
      kv(estimates(x, tr).concat([[tr('Wilson 95% CI of the share (%)'), x.wil ? pc(x.wil[0]) + ' ' + to + ' ' + pc(x.wil[1]) : tr('not known')]]))];
    return { data, test, analysed: kit.trn(x.n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the chi-square goodness-of-fit test: its facts, page, details and figure ---------------- */
  const isGof = pr => !!pr && pr.analysis === 'chisqgof';
  const f2 = v => (fin(v) ? v.toFixed(2) : '');
  const f1 = v => (fin(v) ? v.toFixed(1) : '');
  /* the facts of a goodness-of-fit result pr: each kind by its own name (the hand-over's note counts_in_the_order, in the engine's
     order), the parts as given (its note expected_parts, when they are the engine's shares), the chi-square and the exact P whichever
     leads, the check of the expected counts, Cohen's w */
  function mkGof(pr, m, many, one, notes, left, alone) {
    const ns = Array.isArray(notes) ? notes : [], gs = pr.groups, K = gs.length;
    const nm = ns.find(q => q && q.code === 'counts_in_the_order'), names = nm && Array.isArray(nm.value) && nm.value.length === K ? nm.value.map(String) : gs.map(g => g.name);
    const pn = ns.find(q => q && q.code === 'expected_parts'), ps0 = pn && someParts(pn.value) && pn.value.length === K ? pn.value : null;
    const ps = ps0 && ps0.every((v, i) => Math.abs(v / ps0.reduce((a, b) => a + b, 0) - gs[i].expectedShare) < 1e-12) ? ps0 : null;
    const t = pr.test, exact = t.method === 'exact_multinomial', other = pr.sensitivity && pr.sensitivity.result;
    const chi = exact ? { value: t.chi2, df: t.df, p: other && other.p, shown: other && other.shown, belowFloor: other && other.belowFloor } : t;
    const ex = exact ? t : other && other.method === 'exact_multinomial' ? other : null, ck = (pr.checks || []).find(c => c.id === 'expected_counts') || {};
    return { gof: true, pr, m, many, one, K, names, ps, t, exact, chi, ex, ck, n: pr.counts.total, w: pr.effect.estimate, wci: pr.effect.ci, alpha: t.alpha || 0.05,
      kinds: gs.map((g, i) => ({ name: names[i], n: g.n, e: g.expected, share: g.share, eShare: g.expectedShare })), left: isCount(left) ? left : 0, checked: checkedOnce(alone, notes) };
  }
  /* "9 : 3 : 3 : 1", or the expected shares in per cent when the parts are not known */
  const gofWords = x => (x.ps ? ratio(x.ps) : x.kinds.map(k => pcShort(k.eShare) + '%').join(' : '));
  /* the sentence: the conclusion, then the test that gave the P (exact multinomial or chi-square), then Cohen's w with its 95% CI */
  function sentenceGof(x, tr, pt, plain) {
    const v = { m: low(x.m), e: gofWords(x) };
    const lead = x.t.p < x.alpha ? tr('The counts of {m} differed from the expected {e}', v) : tr('The counts of {m} did not differ significantly from the expected {e}', v);
    const test = x.exact ? tr('exact multinomial test, P = {p}', { p: pt }) : tr('chi-square goodness-of-fit test: χ²({df}) = {c}, P = {p}', { df: x.chi.df, c: f2(x.chi.value), p: pt });
    if (plain) return R.P.bound(R.sciLine(lead, `(${tr('Cohen\'s w = {w}, 95% CI {lo} to {hi}', { w: f2(x.w), lo: f2(x.wci[0]), hi: f2(x.wci[1]) })}; ${tr('P = {p}', { p: pt })})`));
    return R.P.bound(R.sciLine(lead, '(' + test + '; ' + tr('Cohen\'s w = {w}, 95% CI {lo} to {hi}', { w: f2(x.w), lo: f2(x.wci[0]), hi: f2(x.wci[1]) }) + ')'));
  }
  /* the check of the expected counts, with its verdict (RESULT-WORDS-GUIDE rule 7) */
  function expWordsGof(x, tr) {
    const e = f1(x.ck.value), k = x.ck.cellsBelow || 0;
    if (!k) return tr('smallest {e}, so the P is reliable.', { e });
    const under = k === 1 ? tr('1 of {K} under 5', { K: x.K }) : tr('{k} of {K} under 5', { k, K: x.K });
    return x.exact ? tr('smallest {e}, {u}, so the P is from the exact multinomial test, which needs no minimum.', { e, u: under })
      : tr('smallest {e}, {u}, and too many possible outcomes for the exact test, so treat P as a guide only.', { e, u: under });
  }
  function checkLinesGof(x, tr) {
    return [[tr('Independence:'), x.checked ? tr('each {one} counted once, so each count is one independent {one}.', { one: x.one }) : low(advice(x.one, tr))], [tr('Expected counts:'), expWordsGof(x, tr)]];
  }
  /* the table: {measure} | Count | Expected count | Share (%) | Expected (%), one row a kind */
  function tableGof(x, tr) {
    return { head: [cap(x.m), tr('Count'), tr('Expected count'), tr('Share (%)'), tr('Expected (%)')], rows: x.kinds.map(k => [k.name, String(k.n), f1(k.e), pc(k.share), pc(k.eShare)]) };
  }
  /* a kind's name under the axis: at most two lines of at most 12 letters, split between words */
  function wrap(t) {
    const ws = String(t).split(' '), out = [''];
    for (const w of ws) { const cur = out[out.length - 1]; if (cur && (cur + ' ' + w).length > 12) out.push(w); else out[out.length - 1] = cur ? cur + ' ' + w : w; }
    return out.length > 2 ? [out[0], cut(out.slice(1).join(' '), 12)] : out.map(z => cut(z, 12));
  }
  /* the figure: each kind's observed share as a point and its expected share as a dash; no interval for each kind (research Q2) */
  function chartGof(x, tr) {
    const top = Math.min(100, 25 * Math.ceil(100 * Math.max(0.01, ...x.kinds.map(k => Math.max(k.share, k.eShare))) / 25)), ticks = [];
    for (let t = 0; t <= top; t += top <= 50 ? 10 : 25) ticks.push(t);
    const lines = x.kinds.map(k => wrap(k.name)), long = Math.max(...lines.flat().map(t => t.length));
    const X0 = 78, step = Math.max(76, Math.round(long * 9.5 + 14)), X1 = X0 + step * x.K + 10, Y0 = 236, Y1 = 22, y = v => (Y0 - (Y0 - Y1) * v * 100 / top).toFixed(1), W = X1 + 12;
    let s = ticks.map(t => L(72, y(t / 100), X0, y(t / 100)) + TX(68, +y(t / 100) + 6, t, ' text-anchor="end"')).join('')
      + L(X0, 16, X0, Y0) + L(X0, Y0, X1, Y0) + `<text transform="translate(18 129) rotate(-90)" text-anchor="middle" font-size="17" fill="${INK}">${esc(cut(tr('Share (%)'), 30))}</text>`;
    x.kinds.forEach((k, i) => {
      const u = X0 + step * (i + 0.5) + 5;
      s += `<line x1="${u - 26}" y1="${y(k.eShare)}" x2="${u + 26}" y2="${y(k.eShare)}" stroke="${INK}" stroke-width="3"/>`
        + `<circle cx="${u}" cy="${y(k.share)}" r="8" fill="${BLUE}" stroke="#fff" stroke-width="1.4"/>` + lines[i].map((t, j) => TX(u, Y0 + 22 + 19 * j, t, ' text-anchor="middle"')).join('');
    });
    const label = tr('Share of {many} in each kind of {m} (%), observed and expected', { many: x.many, m: low(x.m) });
    return `<svg viewBox="0 0 ${W} 290" font-family="Lexend,sans-serif" role="img" aria-label="${esc(label)}">${s}</svg>`;
  }
  const captionGof = (x, tr) => tr('Share of {many} in each kind of {m} (%; n = {n} {nmany}). The points are the observed shares and the dashes the expected shares, {e}.',
    { many: x.many, m: low(x.m), n: x.n, nmany: units(x.n, x.one, x.many), e: gofWords(x) });
  function factsGof(p, kit) {
    const Rs = p.result, D = Rs.data, s = kit.PL().subj(p.plan.answers), h = Rs.handover || {};
    return mkGof(Rs.primary.result, D.measure || colName(D.measureCol), s.many, s.one, h.notes, h.unit && h.unit.leftMissing, p.plan.answers && p.plan.answers.share === 'no');
  }
  function viewGof(p, kit) {
    const { el, tr } = kit, x = factsGof(p, kit);
    const lines = checkLinesGof(x, tr).map(([b, t]) => el('li', {}, el('b', { text: b }), ' ' + t));
    return { words: [sentenceGof(x, tr, pPage(x.t), true)], table: el('div', {}, elTable(tableGof(x, tr), el), el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, lines)),
      figure: el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: chartGof(x, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), captionGof(x, tr)),
        kit.editLink()) };
  }
  /* the P of the test that does not lead, named */
  const otherP = (x, tr, P) => (x.exact ? [tr('P value (chi-square test)'), P(x.chi)] : [tr('P value (exact multinomial test)'), x.ex ? P(x.ex) : tr('not computed: too many possible outcomes')]);
  function detailsGof(p, kit) {
    const { el, tr, kv } = kit, x = factsGof(p, kit);
    const data = [el('h3', { text: tr('Counts') }),
      kv(x.kinds.map(k => [k.name, tr('{n}, expected {e}', { n: k.n, e: f1(k.e) })]).concat([[tr('No answer'), x.left ? tr('{n} left out, not counted as a kind', { n: x.left }) : tr('None')]]))];
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), x.exact ? tr('Exact multinomial test') : tr('Chi-square goodness-of-fit test')], [tr('Expected share'), gofWords(x)],
        [tr('Chi-square'), tr('χ²({df}) = {c}', { df: x.chi.df, c: f2(x.chi.value) })], [tr('P value'), pPage(x.t)], otherP(x, tr, pPage),
        [tr('Significance level'), String(x.alpha)], [tr('Method'), tr('Cohen\'s w interval by inverting the noncentral chi-square')]]),
      el('h3', { text: tr('Estimate') }),
      kv([[tr('Cohen\'s w'), tr('{w}, 95% CI {lo} to {hi}', { w: f2(x.w), lo: f2(x.wci[0]), hi: f2(x.wci[1]) })]])];
    return { data, test, analysed: kit.trn(x.n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  function ofReport(c) {
    const m = c.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok) return null;
    const asSealed = (Array.isArray(r.notes) ? r.notes : []).some(q => q && q.code === 'parts_as_sealed');
    if (isGof(pr)) return Object.assign(mkGof(pr, m.inText || low(m.name), c.many, c.one, r.notes, r.unit && r.unit.leftMissing, c.alone), { name: m.name, asSealed });
    return Object.assign(mk(pr, m.inText || low(m.name), c.many, c.one, r.notes, r.unit && r.unit.leftMissing, c.alone), { name: m.name, asSealed });
  }
  /* "set before the data" is said of the parts only when the plan was sealed before any data were entered and the parts used are
     its parts (the hand-over's note parts_as_sealed); in every other case it is left out (fix round, 30 Nov 2026, both reviewers) */
  const before = (c, x, kit) => !!(x && x.asSealed && c.sealed && !(kit.afterData ? kit.afterData(c) : c.sealed.dataEntered));
  const setB = (c, x, kit) => (before(c, x, kit) ? kit.tr(', set before the data') : '');
  const MATCHED = 'The kinds were matched with the parts after the data were seen';
  const pRep = (t, kit) => (t && t.shown ? R.P.text(t.p, t.shown, t.belowFloor) : kit.fmtP(t && t.p));
  const reportBin = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the exact binomial test'), testName: tr('Exact binomial test'),
      units: prim && prim.counts && isCount(prim.counts.total) ? prim.counts.total : undefined }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, kit) {
      const { tr } = kit, x = ofReport(c);
      return tr('The share with a yes was compared with the expected share of {e}', { e: x ? expWords(x.p0, x.ps, tr) : '' }) + setB(c, x, kit) + (before(c, x, kit) ? ',' : '') + ' ' + tr('using an exact binomial test (two-sided)');
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, median: false, welchPairs: false }),
    how(c, kit) {
      const { tr } = kit, x = ofReport(c); if (!x) return null;
      return { question: tr('Whether the share of {many} with a yes for {m} differs from the expected share of {e}', { many: c.many, m: x.m, e: expWords(x.p0, x.ps, tr) }) + setB(c, x, kit),
        unit: [tr('Measurement and unit'), tr('{m}, recorded as yes or no once for each of {n} {many}.', { m: x.name, n: x.n, many: units(x.n, c.one, c.many) }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    checkRows(c, { tr, row }) {
      const x = ofReport(c), rows = [row(tr('Independence'), x && x.checked ? tr('Each {one} was {kept} alone and counted once, so each count is one independent {one}', { one: c.one, kept: c.kept })
        : advice(c.one, tr).replace(/\.$/, ''))];
      rows.push(row(tr('Counts'), tr('No minimum count is needed for an exact test')));
      if (x && x.sm) rows.push(row(tr('Smallest possible P'), x.sm.outcome === 'cannot_reach_alpha' ? tr('With {n} {many}, no result could reach P below {a}', { n: x.n, many: units(x.n, c.one, c.many), a: x.alpha })
        : tr('{p} with {n} {many}, so P below {a} could be reached', { p: String(Number(x.sm.value.toPrecision(2))), n: x.n, many: units(x.n, c.one, c.many), a: x.alpha })));
      rows.push(row(tr('Several comparisons'), tr('Only one comparison is made, so no adjustment was needed')));
      return rows;
    },
    /* Figure 1: the Result page's figure */
    draw(c, pageW, { tr }) {
      const m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, reason: tr('no figure is drawn for this test') };
      const x = mk(pr, m.inText || low(m.name), (c.plan.unit || {}).many || tr('units'), '', r.notes, 0), w = Math.min(pageW, 70), h = Math.round(w * 260 / 280 * 10) / 10;
      return { ok: true, svg: chart(x, tr).replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
    section(id, c, kit) {
      const { tr, row, rich, merge } = kit, x = ofReport(c);
      if (!x) return null;
      if (id === 'methods') {
        /* the species and the word for the units, said once: "81 plants", never "81 plants plants" */
        const pl = c.plan, who = R.who(pl.species, c.one, c.many), n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left;
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.name, e: expWords(x.p0, x.ps, tr) };
        const tail = '{m} was recorded as yes or no for each and compared with the expected share of {e}' + (before(c, x, kit) ? ', set before the data.' : '.');
        const first = rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. ' + tail : pl.latin ? '{n} {who} ({latin}) were studied. ' + tail : c.data.ids ? '{n} {who} ({ids}) were studied. ' + tail : '{n} {who} were studied. ' + tail, v);
        const unitS = x.checked ? tr('Each {one} was {kept} alone and counted once, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : advice(c.one, tr);
        const used = n > x.n ? tr('{used} of {all} {many} had an answer and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many })
          : x.n === 1 ? tr('The 1 {one} had an answer and was used.', { one: c.one }) : tr('All {n} {many} had an answer and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        /* the sentence as runs, its P in italics (kit.P); a name from the file is never read as a placeholder */
        const t = tableData(x, tr), out = sentence(x, tr, pRep(x.t, kit)).split(/\bP(?= [=<])/).flatMap((q, i) => (i ? [kit.P, q] : [q]));
        out.push(' ' + (x.left ? (x.left === 1 ? tr('{n} answers were analysed; 1 {one} was left out because the answer was missing.', { n: x.n, one: c.one }) : tr('{n} answers were analysed; {k} {many} were left out because the answer was missing.', { n: x.n, k: x.left, many: c.many }))
          : x.n === 1 ? tr('1 answer was analysed.') : tr('{n} answers were analysed.', { n: x.n })));
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [merge(out), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: caption(x, tr) };
      if (id === 'effect') return { id: 'effect', heading: tr('Effect sizes'), rows: estimates(x, tr).map(r => row(r[0], r[1])).concat([row(tr('Interval method'), tr('Clopper-Pearson (exact); the Wilson 95% CI of the share is {lo} to {hi}%', { lo: x.wil ? pc(x.wil[0]) : '', hi: x.wil ? pc(x.wil[1]) : '' }))]) };
      if (id === 'data') {
        const e2 = Number.isFinite(c.data.entered) ? c.data.entered : null;
        return { id: 'data', heading: tr('Data used'), rows: [row(kit.cap(c.many), e2 == null ? tr('{n} analysed; how many were entered is not known', { n: x.n })
          : tr('{e} entered{ids}; {used} with an answer analysed', { e: e2, ids: c.data.ids ? tr(' ({ids})', { ids: c.data.ids }) : '', used: e2 === x.n ? tr('all {n}', { n: x.n }) : String(x.n) }))] };
      }
      return null;
    },
  };

  /* the report of the chi-square goodness-of-fit test: the same sections, its own words */
  const reportGof = {
    about: (tid, prim, groups, { tr }) => {
      const ex = !!prim && !!prim.test && prim.test.method === 'exact_multinomial';
      return { rank: false, control: '', testThe: ex ? tr('the exact multinomial test') : tr('the chi-square goodness-of-fit test'), testName: ex ? tr('Exact multinomial test') : tr('Chi-square goodness-of-fit test'),
        units: prim && prim.counts && isCount(prim.counts.total) ? prim.counts.total : undefined };
    },
    testRow(c, nP, kit) {
      const { tr } = kit, x = ofReport(c); if (!x) return '';
      const v = { e: gofWords(x), list: x.kinds.map(k => k.name).join(', ') }, set = setB(c, x, kit);
      const eqParts = Array.isArray(x.ps) && x.ps.length > 0 && x.ps.every(p => p === x.ps[0]);
      const matchNote = eqParts ? '' : '. ' + tr(MATCHED);
      return x.exact ? tr('Counts were compared with the expected shares of {e} ({list})', v) + set + (set ? ',' : '') + ' ' + tr('using an exact multinomial test, as an expected count was under 5') + matchNote + '. ' + tr('The chi-square goodness-of-fit test is given beside it')
        : tr('Counts were compared with the expected shares of {e} ({list})', v) + set + (set ? ',' : '') + ' ' + tr('using a chi-square goodness-of-fit test') + matchNote;
    },
    how(c, kit) {
      const { tr } = kit, x = ofReport(c); if (!x) return null;
      return { question: tr('Whether the counts of {m} differ from the expected shares of {e}', { m: x.m, e: gofWords(x) }) + setB(c, x, kit),
        unit: [tr('Measurement and unit'), tr('{m}, recorded as one kind once for each of {n} {many}.', { m: x.name, n: x.n, many: units(x.n, c.one, c.many) }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    checkRows(c, { tr, row }) {
      const x = ofReport(c), rows = [row(tr('Independence'), x && x.checked ? tr('Each {one} was {kept} alone and counted once, so each count is one independent {one}', { one: c.one, kept: c.kept })
        : advice(c.one, tr).replace(/\.$/, ''))];
      if (x) rows.push(row(tr('Expected counts'), cap(expWordsGof(x, tr)).replace(/\.$/, '')));
      rows.push(row(tr('Several comparisons'), tr('Only one comparison is made, so no adjustment was needed')));
      return rows;
    },
    draw(c, pageW, { tr }) {
      const m = c.plan.measures[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, reason: tr('no figure is drawn for this test') };
      const x = mkGof(pr, m.inText || low(m.name), (c.plan.unit || {}).many || tr('units'), '', r.notes, 0), svg = chartGof(x, tr), vw = Number(/viewBox="0 0 (\d+)/.exec(svg)[1]);
      const w = Math.min(pageW, Math.round(70 * vw / 280)), h = Math.round(w * 290 / vw * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', `<svg width="${w}mm" height="${h}mm" viewBox`), page: { w, h } };
    },
    section(id, c, kit) {
      const { tr, row, rich, merge } = kit, x = ofReport(c);
      if (!x) return null;
      if (id === 'methods') {
        const n = Number.isFinite(c.data.entered) ? c.data.entered : x.n + x.left, pl = c.plan, word = units(n, c.one, c.many);
        const who = R.who(pl.species, c.one, c.many, word);
        const v = { n, who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', m: x.name, e: gofWords(x) };
        const eqParts = Array.isArray(x.ps) && x.ps.length > 0 && x.ps.every(p => p === x.ps[0]);
        const tail = '{m} was recorded as one kind for each, and the counts of the kinds compared with the expected shares of {e}' + (before(c, x, kit) ? ', set before the data.' : '.') + (eqParts ? '' : ' ' + MATCHED + '.');
        const first = rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied. ' + tail : pl.latin ? '{n} {who} ({latin}) were studied. ' + tail : c.data.ids ? '{n} {who} ({ids}) were studied. ' + tail : '{n} {who} were studied. ' + tail, v);
        const unitS = x.checked ? tr('Each {one} was {kept} alone and counted once, so the {one} was the unit of analysis.', { one: c.one, kept: c.kept }) : advice(c.one, tr);
        const used = n > x.n ? tr('{used} of {all} {many} had an answer and were used; the others are described in the supplementary information.', { used: x.n, all: n, many: c.many })
          : x.n === 1 ? tr('The 1 {one} had an answer and was used.', { one: c.one }) : tr('All {n} {many} had an answer and were used.', { n: x.n, many: c.many });
        const again = kit.runsLine(c.data.runs);
        return { id: 'methods', heading: tr('Methods'), paragraphs: [merge([...first, ' ' + [unitS, used].join(' ')])].concat(again ? [again] : []) };
      }
      if (id === 'results') {
        const t = tableGof(x, tr), out = sentenceGof(x, tr, pRep(x.t, kit)).split(/\bP(?= [=<])/).flatMap((q, i) => (i ? [kit.P, q] : [q]));
        out.push(' ' + (x.left ? (x.left === 1 ? tr('{n} answers were analysed; 1 {one} was left out because the answer was missing.', { n: x.n, one: c.one }) : tr('{n} answers were analysed; {k} {many} were left out because the answer was missing.', { n: x.n, k: x.left, many: c.many }))
          : x.n === 1 ? tr('1 answer was analysed.') : tr('{n} answers were analysed.', { n: x.n })));
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [merge(out), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: captionGof(x, tr) };
      if (id === 'effect') {
        const o = otherP(x, tr, t => pRep(t, kit));
        return { id: 'effect', heading: tr('Effect sizes'), rows: [row(tr('Cohen\'s w'), tr('{w}, 95% CI {lo} to {hi}', { w: f2(x.w), lo: f2(x.wci[0]), hi: f2(x.wci[1]) })),
          row(tr('Interval method'), tr('Inverting the noncentral chi-square')), row(o[0], o[1])] };
      }
      return reportBin.section(id, c, kit);
    },
  };
  /* the report's words of the test that ran: each function asks which */
  const gofOf = c => { const ms = (c && (c.measures || (c.plan && c.plan.measures))) || [], r = ms[0] && c.results && c.results[ms[0].key]; return isGof(r && r.primary && r.primary.result); };
  const report = Object.fromEntries(Object.keys(reportBin).map(k => [k, k === 'about' ? (tid, ...a) => (tid === 'chisqgof' ? reportGof : reportBin).about(tid, ...a)
    : (...a) => (reportGof[k] && gofOf(k === 'section' ? a[1] : a[0]) ? reportGof : reportBin)[k](...a)]));

  R.register({ id: 'share', tests: TESTS, names: NAMES, fits, runs, view, details, plans, named, planWords, planCompares, planCount, perUnit, plannedAs, buildOptions, input, gather, screen, report });
})(typeof window !== 'undefined' ? window : globalThis);

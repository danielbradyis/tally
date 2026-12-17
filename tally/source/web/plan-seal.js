/* Tally plan: sample size and seal (Oscail Office), design plan P2 (released 22 Nov 2026): P-7 the spread question,
   P-8 the sample-size page (power analysis) with its graph, P-5 review and seal, P-6 the sealed record.
   Sample size: the engine's front door, id "power" (engine/results/permpower.mjs: tDetectable, tPower, tN), called
   once for each number per group on the curve. It takes groups of values; Tally gives it, for each n, groups whose
   SD is exactly the user's SD (equal n, equal SD), so the engine's pooled SD is the planned one. Per pair of groups
   at alpha divided by the number of pairs (Bonferroni, the first step of Holm), as the planned analysis.
   Seal: the canonical form and SHA-256 fingerprint of tally/seal/seal.mjs (window.TallySeal). Unsigned: this trial
   version says so on the stamp itself (Daniel, 21 Nov: "Trial version"). A trusted time from a certified outside
   service is added only when the person asks and agrees (trusted-time.js, job stamp-trial, 30 Nov 2026), and is shown
   only after it has been checked again.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr, trn } = root.TALLY_T, I = root.TallyIcons;
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
  const PL = () => root.TallyPlan;
  const TS = () => root.TallySizing;
  const FROM = 3, TO = 12;
  const fmt = (v, d) => Number.isFinite(v) ? v.toFixed(d) : '';
  const decs = a => Math.max(1, Math.min(4, (String(a.smallest || a.sd || '').split('.')[1] || '').length + 1));

  /* the number per group taken with "Use {n} {many} per group" becomes the questions' own (qflow.js perGroup; fault 10) */
  const same = n => { const Q = root.TallyQuestions; if (Q && Q.perGroup) Q.perGroup(Number(n)); };
  /* the number per group the design's total gives, split equally; '' when it does not split */
  const perOf = (a, g) => { const k = g.length, t = Number(a.total); return k >= 2 && Number.isInteger(t) && t > 0 && t % k === 0 ? String(t / k) : ''; };
  /* the line on the plan page */
  function sizeLine(p) {
    const a = p.plan.answers, s = PL().subj(a), u = PL().diffUnit(a.unit);
    /* no number chosen on the sample-size page yet: what the design said (its total, split equally, and the earlier results it was given),
       never "Not answered yet" over answers already given (Daniel, 8 Dec 2026) */
    if (!a.n) {
      const k = PL().groupsOf(a).length, t = Number(a.total); if (!(k >= 2 && Number.isInteger(t) && t > 0)) return '';
      const size = t % k === 0 ? tr('{n} {many} per group, {t} in all', { n: t / k, many: s.many, t }) : tr('{t} {many} in all', { t, many: s.many });
      const from = [a.earlierMean && a.earlierSd ? tr('earlier mean {m} (SD {sd})', { m: a.earlierMean, sd: a.earlierSd }) : '', a.smallest && a.smallest !== '?' ? tr('smallest change that matters {d} {u}', { d: a.smallest, u }).trim() : ''].filter(Boolean);
      return from.length ? size + '; ' + from.join(', ') : size;
    }
    return a.detect ? tr('{n} {many} per group ({pw}% power to detect {d} {u})', { n: a.n, many: s.many, pw: a.power || 90, d: a.detect, u }) : tr('{n} {many} per group', { n: a.n, many: s.many });
  }

  /* groups of n values with mean 0 and sample SD exactly sd (equal n and SD in every group: the planning assumption) */
  function planningGroups(names, n, sd) {
    const z = Array.from({ length: n }, (_, i) => (i + 1 - (n + 1) / 2) / Math.sqrt(n * (n + 1) / 12) * sd);
    return names.map(name => ({ name, values: z.slice() }));
  }
  async function curve(a) {
    const A = await root.TallyEngine.ready, names = PL().groupsOf(a), sd = Number(a.sd), alpha = Number(a.alpha || 0.05), power = Number(a.power || 90) / 100;
    const difference = a.smallest && a.smallest !== '?' ? Number(a.smallest) : undefined;
    const out = [];
    for (let n = FROM; n <= TO; n++) {
      const r = await A.power(planningGroups(names, n, sd), { alpha, power, difference });
      if (!r || !r.ok) return { reason: (r && r.reason) || 'engine' };
      out.push({ n, d: r.detectable.detectable[0], planned: r.planned });
    }
    return { points: out, pairs: out[0] && out[0].planned ? null : null };
  }

  /* ---------- the design the sample size is worked out for (job stats-jobs-1, 3 Dec 2026) ----------
     From the planned test (plan.js analysis, the question flow's choice) and the cage answers: which of the engine's
     samplesize designs (engine/results/samplesize.mjs) fits it, or { outside } with the reason in plain words. A test
     not listed here is outside what Tally can size, and the page says so instead of giving a number for another design. */
  const SIZING = {
    welch: ['groups'], student: ['groups'], welchanova: ['groups'], anova: ['groups'], mannwhitney: ['groups', true], kruskal: ['groups', true],
    pairedt: ['paired'], rmanova: ['paired'], wilcoxon: ['paired', true], friedman: ['paired', true],
    onesample: ['one'], wilcoxon1: ['one', true], fisher: ['proportions'], kaplanmeier: ['survival'], pearson: ['correlation'],
    additive: ['groups'],   /* l3h: two groups with blocks (three or more go to plan-routing.js): the two-group comparison, SD within blocks */
    /* chisq is left out: the plan does not record whether there are two outcomes or more, and more cannot be sized as two shares (final review, 3 Dec) */
  };
  const LOGS = new Set(['logwelch', 'logwelchanova', 'logpairedt', 'logrmanova', 'logonesample', 'logtwoway']);
  function sizingOf(a) {
    const an = PL().analysis(a), g = PL().groupsOf(a);
    if (!an || !an.id) return { outside: 'none' };
    const k = an.k || g.length, row = SIZING[an.id], holders = PL().unitIsHolder(a);
    /* L7 route hunk: the designs of plan-routing.js */
    const R = root.TallyRouting ? root.TallyRouting.routeOf(a, an) : null; if (R) return { routed: true, id: an.id, ...R };
    if (LOGS.has(an.id)) return { outside: 'log', test: an.test };
    if (!row) return { outside: 'test', test: an.test };
    let design = row[0];
    const rank = !!row[1];
    let unitHolder = false;   /* the treatment goes to whole holders: holders are counted for every outcome (plan-novice M0) */
    if (holders) { if (design === 'groups' && !rank) design = 'holders'; else if (['proportions', 'survival', 'groups'].includes(design)) unitHolder = true; else return { outside: 'holders', test: an.test }; }
    if (design === 'survival' && k !== 2) return { outside: 'test', test: an.test };
    if (['groups', 'paired', 'holders', 'proportions'].includes(design) && k < 2) return { outside: 'none' };
    const all = k * (k - 1) / 2, comparisons = Number.isInteger(an.pairs) && an.pairs >= 1 && an.pairs <= all ? an.pairs : undefined;
    return { design, k, rank, comparisons, id: an.id, unitHolder };
  }
  const FIELDS = { groups: ['sd'], one: ['sd'], paired: ['sdDiff'], holders: ['per', 'sd', 'icc'], proportions: ['p1'], survival: ['p1'], correlation: [] };
  const fieldsOf = z => z.unitHolder ? [...FIELDS[z.design], 'per', 'icc'] : FIELDS[z.design];
  const lossOf = a => { const x = Number(a.lossPct); return a.lossPct !== undefined && a.lossPct !== '' && Number.isFinite(x) && x > 0 && x < 90 ? x / 100 : 0; };
  /* the number to start with so that n are left after the losses: n / (1 - loss), rounded up (engine samplesize.mjs, the same rule) */
  const inflate = (n, loss) => loss > 0 ? Math.ceil(n / (1 - loss) - 1e-9) : n;
  const isT = d => ['groups', 'one', 'paired', 'holders'].includes(d);
  /* the plan for the engine from the page's fields; null while a needed field is empty */
  function planOf(z, a) {
    const v = key => { const x = Number(a[key]); return a[key] !== undefined && a[key] !== '' && Number.isFinite(x) ? x : undefined; };
    const sm = a.smallest && a.smallest !== '?' ? v('smallest') : undefined;
    const o = { design: z.design, k: z.k, rank: z.rank, alpha: Number(a.alpha || 0.05), power: Number(a.power || 90) / 100, ...(z.comparisons ? { comparisons: z.comparisons } : {}), ...(lossOf(a) ? { loss: lossOf(a) } : {}) };
    if (z.design === 'holders' || z.unitHolder) { o.minHolders = 4; if (v('cv') !== undefined) o.cv = v('cv'); }
    if (z.unitHolder) { const m = v('per'), icc = v('icc'); if (!(Number.isInteger(m) && m >= 1) || !(icc >= 0 && icc < 1)) return null; Object.assign(o, { unitHolder: true, m, icc }); }
    if (isT(z.design)) {
      const sd = v(z.design === 'paired' ? 'sdDiff' : 'sd'); if (!(sd > 0)) return null;
      Object.assign(o, z.design === 'paired' ? { sdDiff: sd } : { sd }, sm !== undefined ? { difference: sm } : {});
      if (z.design === 'holders') { const m = v('per'), icc = v('icc'); if (!(Number.isInteger(m) && m >= 1) || !(icc >= 0 && icc < 1)) return null; Object.assign(o, { m, icc }); }
    } else if (z.design === 'proportions' || z.design === 'survival') {
      const p1 = v('p1'); if (!(p1 > 0 && p1 < 100)) return null;
      /* the difference that matters either way: both shares that lie inside 0 to 100 are sized, and the page keeps the larger
         number (final review, 3 Dec: 60% against 30% needs more than 60% against 90%) */
      const ways = sm === undefined ? [undefined] : [p1 + sm, p1 - sm].filter(v => v > 0 && v < 100);
      if (!ways.length) return null;
      const one = p2 => z.design === 'proportions' ? { p1: p1 / 100, ...(p2 !== undefined ? { p2: p2 / 100 } : {}) } : { controlDead: p1 / 100, ...(p2 !== undefined ? { treatedDead: p2 / 100 } : {}) };
      Object.assign(o, one(ways[0]));
      if (ways.length > 1) o.otherWay = { ...o, ...one(ways[1]) };
    } else if (z.design === 'correlation') { if (sm !== undefined) o.r = sm; }
    return o;
  }

  /* P-8: the graph, the plain explanation and the fields */
  function sizePage(host, ctx, back0) {
    const p = ctx.project, a = p.plan.answers, s = PL().subj(a), z = sizingOf(a);
    const u = a.standardised ? tr('SD') : PL().diffUnit(a.unit);   /* a convention in SD units when the spread is not known (plan-novice M3) */
    /* the number kept is the number to start with (losses included); the page works on the number before losses and puts the kept one back on leaving */
    const startFinal = a.nPlan ? a.n : null; let kept = false;
    if (a.nPlan) a.n = a.nPlan;
    const back = () => { if (!kept && startFinal) a.n = startFinal; back0(); };
    const conv = (key, c) => { a.conventions = a.conventions || {}; if (c) a.conventions[key] = c; else delete a.conventions[key]; if (!Object.keys(a.conventions).length) delete a.conventions; };
    const page = (...kids) => host.replaceChildren(el('div', { class: 'pg plan size' }, el('h1', { text: tr('Sample size (power analysis)') }), ...kids,
      el('div', { class: 'nextrow' }, el('button', { type: 'button', class: 'lnk', text: tr('Back to the plan'), onclick: back }))));
    if (z.outside === 'none' && PL().groupsOf(a).length < 2) { ctx.A.say(tr('Name the groups first (Your groups).'), 'warn'); return back(); }
    if (z.routed) return root.TallyRouting.page(host, ctx, back0, z);   /* L7 route hunk */
    if (z.outside) {
      const why = z.outside === 'log' ? tr('Tally cannot work out a sample size for a comparison on log values yet ({test}).', { test: z.test })
        : z.outside === 'holders' ? tr('Tally cannot work out a sample size for this test when whole {holders} get the treatment yet ({test}).', { test: z.test, holders: PL().holdersName(a) })
        : z.test ? tr('Tally cannot work out a sample size for this design yet ({test}).', { test: z.test }) : tr('Tally cannot work out a sample size until the plan names a test.');
      return page(el('p', { class: 'szq qerr', 'data-outside': z.outside, text: why }));
    }
    if (((z.design === 'groups' || z.design === 'one' || z.design === 'holders') && !a.sd) || (z.design === 'paired' && !a.sdDiff)) return spreadCard(host, ctx, back0);
    if (!a.power) a.power = '90';
    if (!a.n) a.n = '6';
    if ((z.design === 'holders' || z.unitHolder) && a.icc === undefined) { a.icc = '0.2'; conv('icc', { what: 'icc', value: 0.2, ref: 'a common middle value (Donner and Klar 2000)' }); }
    if (a.lossPct === undefined && a.flowLoss) { if (a.flowLoss === 'ns') { a.lossPct = String(TS().LOSS_NOT_SURE); conv('loss', { what: 'loss', value: TS().LOSS_NOT_SURE, ref: 'Not sure: 10%' }); } else a.lossPct = String(a.flowLoss); }
    if ((z.design === 'proportions' || z.design === 'survival') && a.p1 === undefined && a.flowP1) a.p1 = a.flowP1;
    const ok = (key, v) => /^\d+(\.\d+)?$/.test(v) && (key === 'lossPct' ? Number(v) < 90 : key === 'icc' ? Number(v) < 1 : Number(v) > 0) && (key !== 'power' || Number(v) < 100) && (key !== 'p1' || Number(v) < 100)
      && ((key !== 'n' && key !== 'per') || (Number.isInteger(Number(v)) && Number(v) >= (key === 'n' ? 2 : 1)));
    const holder = PL().holderName(a), holders = PL().holdersName(a);
    const NV = { many: s.many, one: s.one, holder, holders };
    const field = (key, label, unit, value, notes) => {
      const inp = el('input', { class: 'sz', 'data-key': key, value: String(value ?? ''), inputmode: 'decimal', 'aria-label': label });
      inp.addEventListener('change', () => {
        const v = inp.value.trim();
        if (ok(key, v)) {
          if (key === 'sd' && v !== String(a.sd)) { delete a.paperData; delete a.sdSource; a.standardised && (delete a.standardised); conv('sd'); }
          if (key === 'sdDiff') { delete a.sdSource; delete a.standardised; conv('sd'); }
          if (['smallest', 'icc', 'p1', 'loss'].includes(key.replace('Pct', ''))) conv(key.replace('Pct', ''));
          if (key === 'smallest') a.pageSet = { ...a.pageSet, smallest: true };
          a[key] = v; ctx.save(); draw();
        } else inp.value = String(a[key] ?? '');
      });
      return el('label', { class: 'szf' }, el('b', { text: label }), ...(notes || []).map(k => TS().note(k, NV)), el('span', { class: 'szb' }, inp, unit ? el('u', { text: unit }) : null));
    };
    const perWord = z.design === 'holders' ? cap(holders) : z.design === 'paired' ? cap(s.many) : cap(s.many);
    const LABEL = {
      sd: tr('Spread between {many} (SD)', { many: s.many }), sdDiff: tr('Spread of the differences (SD)'), per: tr('{many} per {holder}', { many: cap(s.many), holder }),
      icc: tr('Likeness within a {holder} (ICC)', { holder }), lossPct: tr('Expected losses before the end'), p1: z.design === 'survival' ? tr('With the event by the end, comparison group') : tr('With a yes, comparison group'),
    };
    const UNIT = { sd: u, sdDiff: u, per: '', icc: '', p1: '%', lossPct: '%' };
    const NOTE = { sdDiff: ['pairedr'], icc: ['icc'], per: ['deff'], lossPct: ['loss'] };
    const graph = el('div', { class: 'szg', 'aria-live': 'polite' }), say = el('p', { class: 'szsay' });
    const use = el('button', { type: 'button', class: 'btn primary big' }), useNeeded = el('button', { type: 'button', class: 'btn big', 'data-act': 'use-needed', hidden: true });
    const smallestLabel = z.design === 'correlation' ? tr('Smallest correlation that matters') : tr('Smallest difference that matters');
    const panel = el('div', { class: 'szp' },
      isT(z.design) ? field('n', z.design === 'holders' ? tr('{many} per group', { many: cap(holders) }) : z.design === 'one' ? cap(s.many) : z.design === 'paired' ? cap(s.many) : tr('{many} per group', { many: cap(s.many) }), '', a.n) : null,
      ...fieldsOf(z).map(key => field(key, LABEL[key], UNIT[key], a[key], NOTE[key])),
      field('power', tr('Power'), '%', a.power, ['power', 'alpha']),
      field('smallest', smallestLabel, z.design === 'correlation' ? '' : z.design === 'proportions' || z.design === 'survival' ? tr('percentage points') : u, a.smallest === '?' ? '' : a.smallest),
      field('lossPct', LABEL.lossPct, '%', a.lossPct, NOTE.lossPct), use, useNeeded);
    const extra = el('div', { class: 'szx' });
    page(el('p', { class: 'szq', text: tr('How many {many} do you need to find the smallest difference that matters to you?', { many: z.design === 'holders' ? holders : s.many }) }),
      el('div', { class: 'szrow' }, el('div', { class: 'szl' }, graph, say), panel), extra);
    notSure(extra, { ctx, a, z, s, u, holder, holders, conv, redraw: () => sizePage(host, ctx, back0) });
    async function draw() {
      const o = planOf(z, a);
      if (!o) { graph.replaceChildren(); say.replaceChildren(el('span', { text: tr('Fill in every number to see the sample size.') })); use.hidden = true; return; }
      graph.replaceChildren(el('p', { class: 'later-note', role: 'status', text: tr('Working it out…') }));
      let r;
      try {
        const E = await root.TallyEngine.ready, { otherWay, ...first } = o;
        r = await E.samplesize(first);
        if (otherWay && r && r.ok) { const r2 = await E.samplesize(otherWay); if (r2 && r2.ok && r2.perGroup > r.perGroup) r = r2; }
      } catch (e) { r = { ok: false, reason: String(e && e.message || e) }; }
      if (!r || !r.ok) { graph.replaceChildren(el('p', { class: 'qerr', text: tr('Tally could not work this out from these numbers.') })); say.replaceChildren(); use.hidden = true; return; }
      const sm = o.difference !== undefined || o.p2 !== undefined || o.treatedDead !== undefined || o.r !== undefined;
      const n = Number(a.n), dd = decs(a), points = r.curve ? r.curve.map(x => ({ n: x.n, d: x.detectable })) : null;
      const at = points ? points.find(x => x.n === n) : null, d = at ? at.d : null;
      graph.replaceChildren(points ? svgGraph(points, n, sm && isT(z.design) ? Number(a.smallest) : null, s, u, dd, perWord) : el('span'));
      const words = [];
      if (points) words.push(tr('The line shows the smallest true difference you have a {pw}% chance of finding, for each number on the axis.', { pw: a.power }) + ' ' + tr('Choose a number where the line is at or below the smallest difference that matters to you.'));
      if (sm) words.push(needWords(z, r, a, s, holders, u));
      if (z.rank) words.push(tr('The test ranks the values, so the number is raised to hold whatever the shape of the data.'));
      if (r.pairs > 1) words.push(tr('Each of the {n} comparisons is made at {a} divided by {n}.', { n: r.pairs, a: r.alpha }));
      /* the holders floor, the losses and the effect the user's own number can find (plan-novice M3, M9) */
      const holderWord = z.design === 'holders' || z.unitHolder, loss = lossOf(a), manyW = holderWord ? holders : s.many;
      const pre = isT(z.design) ? (z.design === 'holders' ? Math.max(n, 4) : n) : r.perGroup, fin = inflate(pre, loss);
      if (holderWord && (r.floorApplied || (z.design === 'holders' && n < 4))) words.push(tr('At least 4 {holders} are used in each group, so that the groups can be compared.', { holders }));
      if (holderWord && r.warnings && r.warnings.includes('few_holders')) words.push(tr('With so few {holders} in a group the result rests on very few numbers.', { holders }));
      if (loss > 0) words.push(tr('Allowing for {l}% lost before the end: start with {n} {many} per group.', { l: Math.round(loss * 1000) / 10, n: fin, many: manyW }));
      say.replaceChildren(el('span', { text: words.join(' ') }));
      if (sm && isT(z.design) && Number.isFinite(r.perGroup) && n < r.perGroup) {
        const dq = { op: 'detectableAt', design: z.design, n: pre, sd: Number(a.sd), sdDiff: Number(a.sdDiff), alpha: o.alpha, power: o.power, comparisons: o.comparisons, m: o.m, icc: o.icc, cv: o.cv };
        TS().call('plannovice', dq).then(q => { if (q && q.ok) say.append(' ', el('span', { 'data-detect': '1', text: tr('With {n} {many} per group you have {pw}% power to find {x} {u} or more, not the {y} you named. The power stays at {pw}%.', { n: pre, many: manyW, pw: a.power, x: TS().fmt(q.detectable, 3), u, y: a.smallest }) })); });
      }
      use.hidden = !pre;
      use.textContent = holderWord ? tr('Use {n} {many} per group', { n: fin, many: holders }) : ['one', 'paired', 'correlation'].includes(z.design) ? tr('Use {n} {many}', { n: fin, many: s.many }) : tr('Use {n} {many} per group', { n: fin, many: s.many });
      const commit = (pre, fin) => {
        a.n = String(fin); a.nPlan = loss > 0 ? String(pre) : undefined; if (a.nPlan === undefined) delete a.nPlan;
        a.detect = d !== null && isT(z.design) ? fmt(d, dd) : ''; a.sizeDesign = z.design; kept = true;
        const groupsN = ['one', 'paired', 'correlation'].includes(z.design) ? 1 : z.k;
        a.sizeTotal = String(fin * groupsN); a.sizeSubjects = holderWord ? String(fin * groupsN * Number(a.per)) : '';
        const cs = a.conventions || {}, prim = cs.smallest || cs.sd || cs.p1 || cs.icc || cs.loss || null;
        a.sizing = { design: z.design, method: r.method, unit: holderWord ? 'holders' : z.design === 'paired' ? 'pairs' : 'subjects', perGroup: pre, total: pre * groupsN, loss, perGroupFinal: fin, totalFinal: fin * groupsN,
          assumes: assumesOf(a, r, z, holderWord, loss), convention: prim ? { what: prim.what, value: prim.value, ref: prim.ref } : null,
          ...(Object.keys(cs).length ? { conventions: JSON.parse(JSON.stringify(cs)) } : {}), sdSource: a.sdSource ? JSON.parse(JSON.stringify(a.sdSource)) : null };
        if (z.design === 'groups' && !z.unitHolder) same(fin); else if (!holderWord) { const Q = root.TallyQuestions; if (Q && Q.chosenTotal) Q.chosenTotal(fin * groupsN); }
        ctx.save(); back0();
      };
      use.onclick = () => commit(pre, fin);
      /* the number needed, one tap away when the number in the box is a different one (plan-novice M3) */
      if (sm && isT(z.design) && Number.isFinite(r.perGroup) && r.perGroup !== pre) { const need = r.perGroup, nf = inflate(need, loss); useNeeded.hidden = false; useNeeded.textContent = holderWord ? tr('Use the {n} {many} per group needed', { n: nf, many: holders }) : tr('Use the {n} {many} per group needed', { n: nf, many: s.many }); useNeeded.onclick = () => commit(need, nf); } else useNeeded.hidden = true;
      if (at) a.detectNow = fmt(d, dd);
    }
    draw();
  }

  /* ---------- "Not sure" (plan-novice M3): every one ends in a number, with a table and one marked planning value ---------- */
  const FAMILY = { groups: 'two_groups', paired: 'paired', one: 'one', holders: 'holders', proportions: 'proportions', survival: 'survival', correlation: 'correlation' };
  const REFS = { convention: 'a convention, not your field\'s evidence' };
  function notSure(box, c) {
    const { ctx, a, z, s, u, holder, holders, conv, redraw } = c, T = TS(), good = v => v !== undefined && v !== '' && v !== '?' && Number(v) > 0;
    const smallestKnown = good(a.smallest), sdv = Number(z.design === 'paired' ? a.sdDiff : a.sd), sdKnown = sdv > 0;
    const alpha = Number(a.alpha || 0.05), power = Number(a.power || 90) / 100, p1 = good(a.p1) ? Number(a.p1) / 100 : undefined;
    const link = (act, text, fn) => el('button', { type: 'button', class: 'lnk', 'data-act': act, text, onclick: fn });
    const bar = el('div', { class: 'acts' }), panel = el('div', { class: 'szconv-host' });
    box.replaceChildren(bar, panel);
    const done = () => { ctx.save(); redraw(); };
    const cells = (res, row) => {
      const f = res.family;
      if (f === 'proportions') return tr('{a}% to {b}%', { a: Math.round((p1 === undefined ? 0.5 : p1) * 1000) / 10, b: Math.round(row.p2 * 1000) / 10 });
      if (f === 'survival') return tr('{a}% to {b}% with the event', { a: Math.round((p1 === undefined ? 0.5 : p1) * 1000) / 10, b: Math.round(row.treatedDead * 1000) / 10 });
      if (f === 'correlation') return String(row.value);
      return sdKnown ? T.fmt(row.value * sdv, 3) : String(row.value);
    };
    const smallestOf = (res, row) => {
      const f = res.family;
      if (f === 'proportions') return String(Math.round(Math.abs(row.p2 - (p1 === undefined ? 0.5 : p1)) * 1000) / 10);
      if (f === 'survival') return String(Math.round(Math.abs(row.treatedDead - (p1 === undefined ? 0.5 : p1)) * 1000) / 10);
      if (f === 'correlation') return String(row.value);
      return sdKnown ? sdText(row.value * sdv) : String(row.value);
    };
    async function effects() {
      const res = await T.call('plannovice', { op: 'convention', family: FAMILY[z.design], k: z.k, comparisons: z.comparisons, rank: z.rank, m: Number(a.per) || undefined, icc: Number(a.icc), p1, controlDead: p1, alpha, power });
      if (!res.ok) { panel.replaceChildren(el('p', { class: 'qerr', text: tr('Tally could not work this out from these numbers.') })); return; }
      panel.replaceChildren(T.pickTable({ res, head: [res.family === 'proportions' || res.family === 'survival' ? tr('Smallest difference (shares)') : res.family === 'correlation' ? tr('Smallest correlation') : sdKnown && u ? tr('Smallest difference ({u})', { u }) : tr('Smallest difference (SD)'), tr('{many} per group', { many: cap(z.unitHolder || z.design === 'holders' ? holders : s.many) })], cells: r => cells(res, r),
        onPick: (row, marked) => { a.smallest = smallestOf(res, row); a.pageSet = { ...a.pageSet, smallest: true }; conv('smallest', { what: res.what, value: row.value, ref: marked ? res.ref : tr('chosen from a table of values'), marked, n: row.n }); done(); } }));
    }
    async function iccs() {
      const res = await T.call('plannovice', { op: 'iccTable', sd: sdv, difference: Number(a.smallest), m: Number(a.per), k: z.k, alpha, power });
      if (!res.ok) return;
      panel.replaceChildren(T.pickTable({ res, head: [tr('Likeness within a {holder} (ICC)', { holder }), tr('{many} per group', { many: cap(holders) })], cells: r => tr('ICC {x}', { x: r.icc }),
        onPick: (row, marked) => { a.icc = String(row.icc); conv('icc', { what: 'icc', value: row.icc, ref: marked ? res.ref : tr('chosen from a table of values'), marked, n: row.n }); done(); } }));
    }
    const sharePanel = () => panel.replaceChildren(T.shareCard({ s, survival: z.design === 'survival', done: (pct, src) => { a.p1 = pct; a.p1Source = src; conv('p1'); done(); } }));
    if (!smallestKnown) bar.append(link('ns-smallest', tr('Not sure what difference matters'), effects));
    if (z.design === 'proportions' || z.design === 'survival') {
      bar.append(link('ns-share', tr('Not sure of the share'), () => { a.p1 = '50'; conv('p1', { what: 'p1', value: 0.5, ref: tr('a convention, not your field\'s evidence') }); done(); }), link('paper-share', tr('Take it from a paper'), sharePanel));
    }
    if ((z.design === 'holders' || z.unitHolder) && smallestKnown && sdKnown && Number(a.per) >= 1) bar.append(link('ns-icc', tr('Not sure about the likeness'), iccs));
    if (!good(a.lossPct)) bar.append(link('ns-loss', tr('Not sure about the losses'), () => { a.lossPct = String(T.LOSS_NOT_SURE); conv('loss', { what: 'loss', value: T.LOSS_NOT_SURE, ref: tr('Not sure: 10%') }); done(); }));
    /* the diminishing return of more subjects per holder */
    if ((z.design === 'holders' || z.unitHolder) && smallestKnown && sdKnown && Number(a.icc) >= 0) {
      T.call('plannovice', { op: 'holderReturn', sd: sdv, difference: Number(a.smallest), icc: Number(a.icc), k: z.k, alpha, power }).then(res => { if (res && res.ok) box.append(holderPicture(res.rows, s, holders, holder)); });
    }
  }
  /* holders needed in each group against subjects in each holder: the bars level off, so many subjects in a few holders do not replace more holders */
  function holderPicture(rows, s, holders, holder) {
    const W = 420, H = 190, L = 44, B = 40, T0 = 22, top = Math.max(...rows.map(r => r.holders)), bw = (W - L - 10) / rows.length;
    const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const parts = rows.map((r, i) => { const h = (H - B - T0) * r.holders / top, x = L + i * bw + 6;
      return `<rect x="${x}" y="${H - B - h}" width="${bw - 12}" height="${h}" fill="#0072B2"/><text x="${x + (bw - 12) / 2}" y="${H - B - h - 5}" text-anchor="middle" font-size="13" fill="#1d2b3a">${r.holders}</text><text x="${x + (bw - 12) / 2}" y="${H - B + 16}" text-anchor="middle" font-size="13" fill="#1d2b3a">${r.m}</text>`; }).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(tr('{holders} needed in each group, by {many} in each {holder}', { holders, many: s.many, holder }))}" font-family="Lexend, sans-serif"><line x1="${L}" x2="${W - 6}" y1="${H - B}" y2="${H - B}" stroke="#1d2b3a"/>${parts}<text x="${(L + W) / 2}" y="${H - 6}" text-anchor="middle" font-size="13" fill="#1d2b3a">${esc(tr('{many} in each {holder}', { many: cap(s.many), holder }))}</text><text x="${L - 6}" y="14" text-anchor="start" font-size="13" fill="#1d2b3a">${esc(tr('{holders} per group', { holders: cap(holders) }))}</text></svg>`;
    return el('div', { class: 'szhr' }, el('div', { class: 'szsvg', svg }));
  }
  /* the plain sentence of the number needed, with the total */
  function needWords(z, r, a, s, holders, u) {
    const x = a.smallest;
    if (z.design === 'holders') return tr('To find {x} {u}: {n} {holders} per group ({m} {many}), {t} {holders} and {tm} {many} in all.', { x, u, n: r.perGroup, holders, m: r.subjectsPerGroup, many: s.many, t: r.total, tm: r.totalSubjects });
    if (z.design === 'paired') return tr('To find {x} {u}: {n} {many}, each measured under every condition.', { x, u, n: r.perGroup, many: s.many });
    if (z.design === 'one') return tr('To find {x} {u}: {n} {many}.', { x, u, n: r.perGroup, many: s.many });
    if (z.design === 'correlation') return tr('To find a correlation of {x}: {n} {many}.', { x, n: r.perGroup, many: s.many });
    const many = z.unitHolder ? holders : s.many;
    if (z.design === 'survival') return tr('To find {x} percentage points more or fewer with the event: {n} {many} per group, {t} in all; about {e} events are needed.', { x, n: r.perGroup, many, t: r.total, e: r.events });
    if (z.design === 'proportions') return tr('To find {x} percentage points: {n} {many} per group, {t} in all.', { x, n: r.perGroup, many, t: r.total });
    return tr('To find {x} {u}: {n} {many} per group, {t} in all.', { x, u, n: r.perGroup, many: s.many, t: r.total });
  }
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
  /* ---------- the spread from an earlier study (job paper-data-build, design paper-data-1 to -3, 1 Dec 2026) ----------
     The values are pasted as they come from a spreadsheet (tabs between the columns, one column per group). The paste is
     read by the datasheet's own reader (data.js parseDelimited at tabs, suggestNames for a names row, parseNumber for a
     number). Each group's n, mean and SD, and the pooled SD, are the engine's (id power); the sample size is the engine's
     power result for the smallest difference that matters to the user, which is theirs: the earlier study's own difference
     is shown beside it, never used as the target (Hoenig and Heisey 2001: no observed power). */
  const MOST = { groups: 20, values: 5000 };
  function readPaste(text) {
    const D = root.TallyData, say = m => ({ ok: false, say: m });
    const t = String(text == null ? '' : text);
    if (!t.trim()) return say(tr('Paste the values first, one column for each group.'));
    if (!t.includes('\t') && !/\n/.test(t.trim())) return say(tr('Paste at least two groups, one column for each group.'));
    let rows;
    try { rows = D.parseDelimited(t, '\t').rows; } catch { return say(tr('Tally could not read what was pasted. Copy the columns from a spreadsheet or a table and paste them again.')); }
    while (rows.length && rows[rows.length - 1].every(v => D.cellKind(v) === 'blank')) rows.pop();
    if (!rows.length) return say(tr('Paste the values first, one column for each group.'));
    const at = D.suggestNames(rows, '\t'), names = at >= 0 ? rows[at] : [], body = rows.slice(at >= 0 ? at + 1 : 0);
    let width = 0; for (const r of rows) if (r.length > width) width = r.length;
    const groups = [];
    for (let j = 0; j < width; j++) {
      const values = [], raw = [];
      for (let i = 0; i < body.length; i++) {
        const c = body[i][j];
        if (D.cellKind(c) === 'blank') { raw.push(''); continue; }
        const v = D.parseNumber(c);
        if (v === null) return say(tr('"{x}" is not a number. Paste only the values, one column for each group, with the group names on the first row.', { x: String(c).trim().slice(0, 30) }));
        values.push(v); raw.push(String(c).trim());
      }
      const nm = D.cellKind(names[j]) === 'blank' ? '' : String(names[j]).replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!values.length && !nm) continue;
      groups.push({ name: nm || tr('Group {n}', { n: j + 1 }), values, raw });
    }
    if (groups.length < 2) return say(tr('Paste at least two groups, one column for each group.'));
    if (groups.length > MOST.groups) return say(tr('Tally takes up to {n} groups here.', { n: MOST.groups }));
    for (const g of groups) {
      if (g.values.length > MOST.values) return say(tr('Tally takes up to {n} values in a group here.', { n: MOST.values }));
      if (g.values.length < 2) return say(g.values.length ? tr('{g} has only one value. Each group needs at least two values to show how much they differ.', { g: g.name }) : tr('{g} has no values. Paste the values for each group, one column each.', { g: g.name }));
    }
    return { ok: true, groups, named: at >= 0 };
  }
  /* what the engine works out from the pasted groups: n, mean and SD of each, the pooled SD, and, for a smallest difference
     that matters, the sample size */
  async function workedOut(groups, a, difference) {
    const A = await root.TallyEngine.ready;
    const r = await A.power(groups.map(g => ({ name: g.name, values: g.values })), { alpha: Number(a.alpha || 0.05), power: Number(a.power || 90) / 100, difference });
    if (!r || !r.ok) return { ok: false, reason: (r && r.reason) || 'engine' };
    const means = r.groups.map(g => g.mean);
    return { ok: true, groups: r.groups, pooledSd: r.planning.sd, diff: Math.max(...means) - Math.min(...means), pairs: r.planning.pairs, nNeeded: r.planned ? r.planned.nNeeded : null };
  }
  const placesOf = groups => { let m = 0; for (const g of groups) for (const x of g.raw) m = Math.max(m, (/\.(\d+)/.exec(x.replace(/[eE].*$/, '')) || [, ''])[1].length); return Math.max(1, Math.min(4, m)); };
  /* a spread kept as the plain number the sample size page takes (four significant figures) */
  const sdText = v => { const d = Math.max(2, Math.min(10, 3 - Math.floor(Math.log10(v)))); return String(Number(v.toFixed(d))); };
  /* the measure as a phrase that reads right with a countable or an uncountable thing: never "how much larvae" */
  const measureOf = a => String(a.measure || tr('the measure')).toLowerCase();
  const unitSp = u => u ? ' ' + u : '';

  /* the paste page: the sheet, what Tally worked out, the sample size */
  function pastePage(host, ctx, back) {
    const p = ctx.project, a = p.plan.answers, s = PL().subj(a), u = PL().diffUnit(a.unit);
    const text = el('textarea', { class: 'pdta', 'aria-label': tr('Values from the earlier study'), spellcheck: 'false', rows: '10' });
    const sheet = el('div', { class: 'pdsheet' }), out = el('div', { class: 'pdout' });
    const source = el('input', { class: 'pdsrc', 'data-key': 'source', 'aria-label': tr('Where the data come from'), maxlength: '200', value: String((a.paperData && a.paperData.source) || '') });
    const smallest = el('input', { class: 'pdsm', 'data-key': 'smallest', inputmode: 'decimal', 'aria-label': tr('Smallest difference that matters'), value: a.smallest && a.smallest !== '?' ? String(a.smallest) : '' });
    let cur = null, seq = 0;
    const num = () => { const v = smallest.value.trim(); return /^\d+(\.\d+)?$/.test(v) && Number(v) > 0 ? Number(v) : null; };
    function table(g, dd) {
      const rows = Math.max(...g.map(x => x.raw.length));
      return el('table', { class: 'pdt' },
        el('thead', {}, el('tr', {}, el('th', {}), g.map(x => el('th', { text: x.name })))),
        el('tbody', {}, Array.from({ length: rows }, (_, i) => el('tr', {}, el('th', { text: String(i + 1) }), g.map(x => el('td', { text: x.raw[i] || '' }))))));
    }
    async function update() {
      const my = ++seq, r = readPaste(text.value);
      cur = null;
      if (!text.value.trim()) { sheet.replaceChildren(text); out.replaceChildren(); return; }
      if (!r.ok) { sheet.replaceChildren(text); out.replaceChildren(el('p', { class: 'pdnote', role: 'status', text: r.say })); return; }
      let w; try { w = await workedOut(r.groups, a, num() || undefined); } catch (e) { w = { ok: false, reason: String(e && e.message || e) }; }
      if (my !== seq) return;
      if (!w.ok) { sheet.replaceChildren(text); out.replaceChildren(el('p', { class: 'pdnote', role: 'status', text: w.reason === 'no_spread' ? tr('Every value in each group is the same, so there is no spread to work from.') : (root.TallyEngineAdapter && root.TallyEngineAdapter.reasonSentence ? root.TallyEngineAdapter.reasonSentence(w.reason, tr) : tr('Tally could not work out a result from these data, so nothing was run.')) })); return; }
      const dd = placesOf(r.groups), unit = unitSp(u);
      cur = { r, w, dd };
      sheet.replaceChildren(table(r.groups, dd), el('button', { type: 'button', class: 'lnk pdclear', text: tr('Paste different data'), onclick: () => { text.value = ''; update(); text.focus(); } }));
      const many = w.groups.length > 2, d = num(), use = el('button', { type: 'button', class: 'btn primary big pduse' }), graph = el('button', { type: 'button', class: 'btn big pdgraph', text: tr('Show the graph') });
      const keep = (go, cz) => () => {
        a.sd = sdText(cz ? cz.sd : w.pooledSd); a.smallest = String(d); a.pageSet = { ...a.pageSet, smallest: true }; delete a.standardised; a.sdSource = { form: 'raw', method: 'pooled_sd', quality: 'exact', browne: !!cz, sd: Number(w.pooledSd.toPrecision(10)) };
        a.paperData = { from: 'earlier study', source: source.value.trim().slice(0, 200), pooledSd: Number(w.pooledSd.toPrecision(10)), unit: u, groups: r.groups.map(g => ({ name: g.name, values: g.values.slice() })) };
        if (go) { const nn = cz ? cz.n : w.nNeeded; a.n = String(nn); a.detect = String(d); same(nn); }
        ctx.save(); go ? back() : sizePage(host, ctx, back);
      };
      use.textContent = d && w.nNeeded ? tr('Use {n} {many} per group', { n: w.nNeeded, many: s.many }) : '';
      use.onclick = keep(true); graph.onclick = keep(false);
      out.replaceChildren(
        el('div', { class: 'pdcard' }, el('h2', { text: tr('What Tally worked out') }),
          el('table', { class: 'pdt pds' },
            el('thead', {}, el('tr', {}, el('th', {}), el('th', { text: cap(s.many) }), el('th', { text: u ? tr('Mean ({u})', { u }) : tr('Mean') }), el('th', { text: u ? tr('SD ({u})', { u }) : tr('SD') }))),
            el('tbody', {}, w.groups.map(g => el('tr', {}, el('th', { text: g.name }), el('td', { text: String(g.n) }), el('td', { text: fmt(g.mean, dd) }), el('td', { text: fmt(g.sd, dd) }))))),
          el('p', { class: 'pdl', text: (many ? tr('Largest difference between the means') : tr('Difference between the means')) + ': ' + fmt(w.diff, dd) + unit }),
          el('p', { class: 'pdl', text: tr('Spread between {many} (pooled SD)', { many: s.many }) + ': ' + fmt(w.pooledSd, dd) + unit })),
        el('div', { class: 'pdcard' },
          el('label', { class: 'szf' }, el('b', { text: tr('Smallest difference that matters to you') }), el('span', { class: 'szb' }, smallest, u ? el('u', { text: u }) : null)),
          d && w.nNeeded ? [el('p', { class: 'pdl', text: tr('To find a difference of {x} with {pw}% power:', { x: d + unit, pw: a.power || 90 }) }),
            el('p', { class: 'pdbig', text: tr('{n} {many} per group', { n: w.nNeeded, many: s.many }) }),
            el('div', { class: 'acts' }, use, graph)] : el('p', { class: 'pdl', text: tr('Type the smallest difference that would matter to you, and Tally works out how many {many} each group needs.', { many: s.many }) })));
      /* the same data with a safety margin for a small earlier study: Browne's upper 80% limit of the spread, beside the plain number (plan-novice M3) */
      const card2 = out.querySelectorAll('.pdcard')[1];
      if (d && w.nNeeded && card2) {
        TS().call('planpaper', { form: 'pooled', groups: w.groups.map(g => ({ n: g.n, sd: g.sd })) }).then(async b => {
          if (my !== seq || !b.ok || !b.browne) return;
          const q = await TS().call('samplesize', { design: 'groups', k: w.groups.length, sd: b.browne.upper, difference: d, alpha: Number(a.alpha || 0.05), power: Number(a.power || 90) / 100 });
          if (my !== seq || !q.ok) return;
          const cz = { sd: b.browne.upper, n: q.perGroup }, safe = el('button', { type: 'button', class: 'btn big pdsafe', text: tr('Use {n} {many} per group', { n: q.perGroup, many: s.many }), onclick: keep(true, cz) });
          card2.append(el('p', { class: 'pdl' }, tr('With a safety margin for a small earlier study (the upper 80% limit of the spread, {x}{u}): {n} {many} per group', { x: TS().fmt(b.browne.upper, 4), u: unit, n: q.perGroup, many: s.many }), TS().note('browne')), el('div', { class: 'acts' }, safe));
        });
      }
    }
    text.addEventListener('input', update); text.addEventListener('paste', () => setTimeout(update, 0));
    smallest.addEventListener('change', update);
    sheet.append(text);
    host.replaceChildren(el('div', { class: 'pg plan size pd' },
      el('h1', { text: tr('Sample size (power analysis)') }),
      el('div', { class: 'pdrow' },
        el('div', { class: 'pdl1' }, el('h2', { class: 'pdh', text: tr('Paste the values from your earlier study or a published study') }),
          el('label', { class: 'pdf' }, el('b', { text: tr('Where the data come from') }), source), sheet),
        out),
      el('div', { class: 'nextrow' }, el('button', { type: 'button', class: 'lnk', text: tr('Back'), onclick: () => spreadCard(host, ctx, back) }))));
    text.focus();
  }

  /* P-7: where the spread comes from: an earlier study (paste its values), or a best guess typed in */
  function spreadCard(host, ctx, back) {
    const p = ctx.project, a = p.plan.answers, s = PL().subj(a), zz = sizingOf(a), paired = zz.design === 'paired', T = TS();
    const setConv = (key, c) => { a.conventions = a.conventions || {}; a.conventions[key] = c; };
    const sdKey = paired ? 'sdDiff' : 'sd';
    const finish = () => { ctx.save(); sizePage(host, ctx, back); };
    const nsBox = el('div', { class: 'szx' });
    const notSureSpread = async () => {
      const al = Number(a.alpha || 0.05), pw = Number(a.power || 90) / 100, d = Number(a.smallest), design = paired ? 'paired' : zz.design === 'one' ? 'one' : 'groups';
      const unitW = PL().diffUnit(a.unit);
      if (a.smallest && a.smallest !== '?' && d > 0) {
        const res = await T.call('plannovice', { op: 'sdTable', design, k: zz.k, comparisons: zz.comparisons, difference: d, sds: [d, 2 * d, 3 * d], alpha: al, power: pw });
        if (!res.ok) return;
        nsBox.replaceChildren(T.pickTable({ res, head: [unitW ? tr('Spread, SD ({u})', { u: unitW }) : tr('Spread (SD)'), tr('{many} per group', { many: cap(s.many) })], cells: r => String(r.sd),
          onPick: (row, marked) => { a[sdKey] = sdText(row.sd); delete a.paperData; a.sdSource = { form: 'guess', method: 'sd_table', quality: 'guess', browne: false, sd: row.sd }; setConv('sd', { what: 'sd', value: row.sd, ref: marked ? res.ref : tr('chosen from a table of values'), marked, n: row.n }); finish(); } }));
      } else {
        const res = await T.call('plannovice', { op: 'convention', family: FAMILY[zz.design] || 'two_groups', k: zz.k, comparisons: zz.comparisons, rank: zz.rank, m: Number(a.per) || 5, icc: Number(a.icc) || 0.2, alpha: al, power: pw });
        if (!res.ok) return;
        nsBox.replaceChildren(T.pickTable({ res, head: [tr('Smallest difference (SD)'), tr('{many} per group', { many: cap(s.many) })], cells: r => String(r.value),
          onPick: (row, marked) => { a[sdKey] = '1'; a.smallest = String(row.value); a.pageSet = { ...a.pageSet, smallest: true }; a.standardised = true; delete a.paperData; a.sdSource = { form: 'standardised', method: 'convention', quality: 'guess', browne: false, sd: 1 };
            setConv('smallest', { what: res.what, value: row.value, ref: marked ? res.ref : tr('chosen from a table of values'), marked, n: row.n }); finish(); } }));
      }
    };
    const paperBox = T.paperCard({ a, s, u: PL().diffUnit(a.unit), paired, done: (v, src) => { a[sdKey] = sdText(v); delete a.paperData; delete a.standardised; a.sdSource = { ...src, sd: src.sd }; finish(); } });
    const inp = el('input', { class: 'fin', 'data-key': 'sd', inputmode: 'decimal', 'aria-label': tr('Your best guess of the spread (SD)') });
    const err = el('p', { class: 'qerr', role: 'alert' });
    const go = () => { const v = inp.value.trim(); if (!/^\d+(\.\d+)?$/.test(v) || !(Number(v) > 0)) { err.textContent = tr('Type a number above zero.'); return; } a[sdKey] = v; delete a.paperData; delete a.sdSource; delete a.standardised; if (a.conventions) delete a.conventions.sd; finish(); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    host.replaceChildren(el('div', { class: 'pg plan size' },
      el('h1', { text: tr('Sample size (power analysis)') }),
      el('p', { class: 'szq', text: tr('How many {many} per group do you need to find the smallest difference that matters to you?', { many: s.many }) }),
      paired ? null : el('div', { class: 'q sd pdintro' },
        el('h2', { class: 'fup', text: tr('Use data from an earlier study') }),
        el('p', { class: 'pdp', text: tr('Tally needs to know how much {measure} usually varies from one {one} to the next. A published study that measured the same thing can tell it.', { measure: measureOf(a), one: s.one }) }),
        el('ol', { class: 'pdsteps' },
          el('li', { text: tr('Find the raw data in the paper: a table of one value per {one}, or a supplementary file (Excel or CSV). Often it is linked under "Data availability".', { one: s.one }) }),
          el('li', { text: tr('Copy the values for each group. Use a different column for each group.') }),
          el('li', { text: tr('Paste them into the sheet on the next screen. Tally works out the rest.') })),
        el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', text: tr('Paste the data'), onclick: () => pastePage(host, ctx, back) }))),
      paperBox,
      el('div', { class: 'q sd pdno' },
        el('h2', { class: 'fup', text: tr('I have no earlier data') }),
        el('b', { class: 'pdlab', text: tr('Your best guess of how much {measure} varies from one {one} to the next (SD)', { measure: measureOf(a), one: s.one }) }), T.note('sdse'),
        el('label', { class: 'field n wide' }, inp, el('u', { text: PL().diffUnit(a.unit) })), err,
        el('div', { class: 'nextrow' }, el('button', { type: 'button', class: 'btn primary big', text: tr('Show me'), onclick: go }), el('button', { type: 'button', class: 'lnk', text: tr('Back'), onclick: back }),
          el('button', { type: 'button', class: 'lnk', 'data-act': 'ns-spread', text: tr('Not sure: show me some choices'), onclick: notSureSpread })), nsBox)));
  }
  /* the curve as an SVG line graph (Okabe-Ito blue line, vermilion chosen point) */
  function svgGraph(points, n, smallest, s, u, dd, axis) {
    const W = 640, H = 420, L = 72, R = 16, T = 16, B = 64;
    let max = 0; for (const x of points) if (x.d > max) max = x.d;
    if (smallest && smallest > max) max = smallest;
    const step = nice(max / 5), top = Math.ceil(max / step) * step;
    const X = v => L + (v - FROM) / (TO - FROM) * (W - L - R), Y = v => T + (1 - v / top) * (H - T - B);
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const parts = [];
    for (let v = 0; v <= top + 1e-9; v += step) parts.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e6eaf0"/><text x="${L - 10}" y="${Y(v) + 5}" text-anchor="end" font-size="14" fill="#1d2b3a">${fmt(v, step < 0.1 ? 2 : step < 1 ? 1 : 0)}</text>`);
    for (const x of points) parts.push(`<line x1="${X(x.n)}" x2="${X(x.n)}" y1="${H - B}" y2="${H - B + 6}" stroke="#1d2b3a" stroke-width="1.5"/><text x="${X(x.n)}" y="${H - B + 24}" text-anchor="middle" font-size="14" fill="#1d2b3a">${x.n}</text>`);
    parts.push(`<line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="#1d2b3a" stroke-width="1.5"/><line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#1d2b3a" stroke-width="1.5"/>`);
    if (smallest) parts.push(`<line x1="${L}" x2="${W - R}" y1="${Y(smallest)}" y2="${Y(smallest)}" stroke="#5b6775" stroke-dasharray="6 5" stroke-width="1.5"/><text x="${W - R}" y="${Y(smallest) - 8}" text-anchor="end" font-size="13" fill="#5b6775">${esc(tr('Smallest difference that matters: {x} {u}', { x: fmt(smallest, dd), u }))}</text>`);
    parts.push(`<polyline fill="none" stroke="#0072B2" stroke-width="2.5" points="${points.map(x => X(x.n) + ',' + Y(x.d)).join(' ')}"/>`);
    for (const x of points) if (x.n !== n) parts.push(`<circle cx="${X(x.n)}" cy="${Y(x.d)}" r="4.5" fill="#fff" stroke="#0072B2" stroke-width="2"/>`);
    const at = points.find(x => x.n === n);
    if (at) parts.push(`<line x1="${X(n)}" x2="${X(n)}" y1="${Y(at.d)}" y2="${H - B}" stroke="#D55E00" stroke-dasharray="4 4" stroke-width="1.5"/><line x1="${L}" x2="${X(n)}" y1="${Y(at.d)}" y2="${Y(at.d)}" stroke="#D55E00" stroke-dasharray="4 4" stroke-width="1.5"/><rect x="${X(n) - 6}" y="${Y(at.d) - 6}" width="12" height="12" fill="#D55E00"/><text x="${X(n) + 14}" y="${Y(at.d) - 40}" font-size="16" font-weight="600" fill="#1d2b3a">${esc(tr('{n} per group finds {d} {u}', { n, d: fmt(at.d, dd), u }))}</text>`);
    parts.push(`<text x="${(L + W - R) / 2}" y="${H - 14}" text-anchor="middle" font-size="15" fill="#1d2b3a">${esc(axis || tr('{many} per group', { many: cap(s.many) }))}</text><text transform="translate(18 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="15" fill="#1d2b3a">${esc(tr('Smallest difference you can find ({u})', { u }))}</text>`);
    return el('div', { class: 'szsvg', svg: `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(tr('Sample size graph'))}" font-family="Lexend, sans-serif">${parts.join('')}</svg>` });
  }
  function nice(x) { const e = Math.pow(10, Math.floor(Math.log10(x || 1))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }

  /* ---------- seal ---------- */
  /* the eight things the seal holds (P-5 and P-6 show the same list) */
  function items(p) {
    const a = p.plan.answers, an = PL().analysis(a), g = PL().groupsOf(a), s = PL().subj(a), u = PL().unitShort(a.unit);
    const st = PL().story(a), ap = PL().approval(a), lay = PL().layoutSummary ? PL().layoutSummary(a) : '';   /* optional fields are listed only when filled, so an old plan has the list it always had */
    return [
      ...(st.background ? [[tr('Background'), st.background]] : []), ...(st.aims ? [[tr('Aims'), st.aims]] : []),
      ...(ap.committee ? [[tr('Ethics committee'), ap.committee]] : []), ...(ap.licence ? [[tr('Licence or approval number'), ap.licence]] : []),
      [tr('Primary measure'), [a.measure + (u ? ` (${u})` : ''), a.when].filter(Boolean).join(', ')],
      [tr('Test'), an ? an.test : ''],
      [tr('Significance level'), an && an.none ? tr('None') : String(an ? an.alpha : '')],
      [tr('Smallest difference that matters'), (() => {
        if (a.smallest === '?') return tr('Not decided');
        const fa = (a.flow && a.flow.answers) || {};
        const rs = fa.r_smallest, oc = fa.o_change;
        const isPct = (rs && (rs.unit === '%' || rs.kind === 'pct' || String(rs.mode || '') === '%'))
          || (oc && oc.unit === '%')
          || a.smallestUnit === '%'
          || /%\s*$/.test(String(a.smallest || ''));
        if (isPct) {
          const mu = Number(a.earlierMean || a.mean || fa.s_e_mean || (fa.o_prev && fa.o_prev.mean) || (fa.o_pub && fa.o_pub.mean));
          const pct = Number(String(a.smallest || '').replace(/%\s*$/, ''));
          if (Number.isFinite(mu) && mu > 0 && Number.isFinite(pct)) {
            const abs = +(mu * pct / 100).toPrecision(3);
            const u = PL().diffUnit(a.unit);
            return u ? `${pct}% (${abs} ${u})` : `${pct}% (${abs})`;
          }
          return `${String(a.smallest).replace(/%\s*$/, '')}%`;
        }
        return `${a.smallest} ${a.standardised ? tr('SD') : PL().diffUnit(a.unit)}`;
      })()],
      [tr('Comparisons'), an ? an.comparisons : ''],
      [tr('Unit'), PL().unitIsHolder(a) ? cap(PL().holderName(a)) : cap(s.one)],
      [tr('Groups and sizes'), an && an.none ? (a.total ? `${a.total} ${s.many}` : '?') : g.map(x => `${x} ${a.n || perOf(a, g) || tr('size not set')}`).join(', ')],   /* the design's total split equally when no number was chosen on the sample-size page, never "?" (review, 8 Dec 2026) */
      ...sizingItems(a),
      [tr('Leaving a value out'), tr('Only with a recorded reason')],
      ...(lay ? [[tr('Experimental layout'), lay]] : []),
      ...(root.TallyPlanAllocation ? root.TallyPlanAllocation.sealItems(a) : []),   // plan-allocation hook
      ...spreadItem(a), ...sourceItem(a),
      ...rulesItem(p),
    ];
  }
  /* the impossible-value rules set on the datasheet (sheet-checks.js, row 1.14), only when there are some, so an older plan has the list it always had */
  function rulesItem(p) { const C = root.TallySheetChecks, line = C && C.planLine ? C.planLine(p) : ''; return line ? [[tr('Impossible-value rules'), line]] : []; }
  /* where the spread (SD) of the sample size came from, only when it came from an earlier study */
  function spreadItem(a) {
    const d = a.paperData; if (!d || !Array.isArray(d.groups)) return [];
    const n = d.groups.reduce((t, g) => t + g.values.length, 0);
    return [[tr('Spread (SD) from'), tr('{sd}{u} (pooled), from an earlier study{src}: {k} groups, {n} values', { sd: sdText(d.pooledSd), u: d.unit ? ' ' + d.unit : '', src: d.source ? ' (' + d.source + ')' : '', k: d.groups.length, n })]];
  }

  /* what the sample-size page worked out and what it assumed: the losses, any convention and where the spread came from (plan-novice M3, M9) */
  const WHAT = { d: 'd', dz: 'dz', f: 'f', h: 'h', f2: 'f2', r: 'r', rho: 'rho', icc: 'ICC', p1: 'share', sd: 'SD', loss: 'losses', smallest: 'smallest difference', rate_ratio: 'rate ratio', hazard_ratio: 'hazard ratio', margin_sd: 'margin (SD)', difference_of_differences_sd: 'difference of differences (SD)',
    /* L7b: the words for every convention the routed designs (plan-routing.js) can record */
    cv: 'spread as a share of the average', rate1: 'average count in the comparison group', cols: 'number of outcomes', duration: 'follow-up time', controlMedian: 'typical time to the event', accrual: 'time over which they join', kappa1: 'kappa',
    unitsPerSubcluster: 'readings per unit', m: 'number per holder', times: 'times measured', paired_r: 'correlation between measurements', interaction_difference_of_differences_sd: 'difference of differences (SD)', variance_ratio: 'variance ratio', 'rate ratio': 'rate ratio',
    'hazard ratio': 'hazard ratio', 'share with the event': 'share with the event', "Cohen's w": 'w', "Cohen's h": 'h', w: 'w', 'equivalence margin': 'margin (SD)', 'equivalence margin (non-inferiority)': 'margin (SD)', 'standardised difference d': 'd', 'correlation r': 'r',
    'share rated yes': 'share rated yes', 'share in the comparison group': 'share in the comparison group' };
  const FORMW = { sd: 'an SD', se: 'an SE', pm_unmarked: 'a ± that was not marked', ci: 'an interval of one mean', diff_ci: 'an interval of a difference', median_iqr: 'a median with quartiles', median_range: 'a median with a range', median_range_iqr: 'a five-number summary',
    pooled: 'the SDs of several groups', paired_t: 'a paired t value', paired_r: 'the SDs before and after', guess: 'a table of guesses', standardised: 'a convention in SD units', raw: 'the pasted values' };
  function sizingItems(a) {
    const z = a.sizing, out = [];
    if (z && z.loss > 0) out.push([tr('Allowing for losses'), tr('{l}% expected: start with {n} per group ({m} needed)', { l: Math.round(z.loss * 1000) / 10, n: z.perGroupFinal, m: z.perGroup })]);
    const cs = a.conventions && typeof a.conventions === 'object' ? Object.entries(a.conventions) : [];
    if (cs.length) out.push([tr('Convention used'), cs.map(([k, c]) => tr('{w} {v}{r}', { w: tr(WHAT[c.what] || WHAT[k] || k), v: c.value, r: c.marked === false ? ' ' + tr('(chosen from a table of values)') : '' })).join('; ') + '. ' + tr('A convention is a common starting value, not evidence from your field.')]);
    return out;
  }
  function sourceItem(a) {
    const d = a.sdSource; if (!d || a.paperData || d.form === 'raw') return [];
    const u = a.standardised ? '' : PL().diffUnit(a.unit);
    return [[tr('Spread (SD) from'), tr('{sd}{u}, from {how}{b}', { sd: sdText(Number(a.sd || a.sdDiff)), u: u ? ' ' + u : '', how: tr(FORMW[d.form] || d.form), b: d.browne ? ', ' + tr('with the upper 80% limit for a small earlier study') : '' })]];
  }
  /* the assumed values as { id, label, value } for the report (plan-novice M7): the engine's method ids in plain words, then each number the size rests on */
  const ASSUME_WORDS = { normal_errors: 'values roughly bell-shaped', equal_variances: 'equal spread in every group', equal_n: 'equal numbers in every group', bonferroni: 'significance level split over the comparisons', rank_are_0864: 'rank test allowed for (divided by 0.864)',
    design_effect: 'design effect for {holders} sharing a holder', independent_subjects: 'independent subjects', normal_approximation: 'normal approximation', proportional_hazards: 'hazards in proportion', all_followed_to_end: 'everyone followed to the end', bivariate_normal: 'both measures roughly bell-shaped' };
  function assumesOf(a, r, z, holderWord, loss) {
    const out = [], ids = [...(r.assumes || []), ...(holderWord && !(r.assumes || []).some(x => /design_effect|icc/.test(x)) ? ['design_effect'] : [])];
    for (const id of ids) out.push({ id, label: tr(ASSUME_WORDS[id] || 'an assumption of the method', { holders: a.holders || PL().holdersName(a) }), value: id === 'design_effect' && Number.isFinite(r.deff) ? r.deff : null });
    const nv = k => { const x = Number(a[k]); return a[k] !== undefined && a[k] !== '' && Number.isFinite(x) ? x : null; };
    const add = (id, label, value) => { if (value !== null && value !== undefined) out.push({ id, label: tr(label), value }); };
    add('sd', 'spread (SD)', nv(z.design === 'paired' ? 'sdDiff' : 'sd')); add('smallest', 'smallest difference that matters', nv('smallest'));
    add('power', 'power (%)', nv('power')); add('alpha', 'significance level', Number(a.alpha || 0.05));
    if (holderWord) { add('icc', 'likeness within a holder (ICC)', nv('icc')); add('per', 'subjects per holder', nv('per')); }
    if (z.design === 'proportions' || z.design === 'survival') add('p1', 'share in the comparison group (%)', nv('p1'));
    add('loss', 'expected losses (fraction)', loss);
    return out;
  }
  /* the confirmatory family (row 5.10) is read from the plan's answers, which the seal holds, so it is shown beside Comparisons without
     becoming a new sealed item: a sealed record and its fingerprint stay exactly as they were (AGENTS rules 8 and 10) */
  function withFamily(list, answers) {
    const P = PL(), an = P && answers ? P.analysis(answers) : null, f = an && P.family ? P.family(an) : null;
    if (!f || list.some(([k]) => k === tr('Confirmatory family'))) return list;
    const at = list.findIndex(([k]) => k === tr('Comparisons')), row = [tr('Confirmatory family'), f.text];
    return at < 0 ? list.concat([row]) : list.slice(0, at + 1).concat([row], list.slice(at + 1));
  }
  const rec = list => el('dl', { class: 'srec' }, list.map(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]).flat());
  function confirm(host, ctx, _rows, after) {
    const p = ctx.project, list = items(p);
    const err = el('p', { class: 'qerr', role: 'alert' });
    const d = el('dialog', { class: 'sealdlg', 'aria-label': tr('Seal the plan') },
      el('h2', { text: tr('Seal this plan?') }),
      rec(withFamily(list, p.plan.answers)), err,
      el('div', { class: 'acts' },
        el('button', { type: 'button', class: 'btn primary big', text: tr('Seal and lock'), onclick: async () => {
          try { await seal(p, list); d.close(); ctx.save(); if (after) after(); else root.TallyPlan.render(host, ctx); }
          catch (e) { err.textContent = e && e.code === 'no-webcrypto' ? tr('This page cannot make fingerprints here (it needs the desktop app or a page opened from a file). Nothing was sealed.') : tr('Could not seal: {m}', { m: e && e.message || e }); }
        } }),
        el('button', { type: 'button', class: 'lnk', text: tr('Keep editing'), onclick: () => d.close() })));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  /* the stamp is the user's choice, never enforced (Daniel, 2 Dec 2026): a finished, unsealed plan gets one plain reminder, once per
     project in a session, when its data are analysed; no red, no mark on the result or the report (Q205, ROAD D8) */
  const reminded = new Set();
  function remind(host, ctx, after) {
    const p = ctx.project;
    if (!p || p.plan.sealed || reminded.has(p.id) || !PL().analysis(p.plan.answers) || !host) return false;
    reminded.add(p.id);
    const note = el('div', { class: 'stampnote', role: 'status' },
      el('span', { text: tr('A stamped design shows your analysis was planned before you ran it.') }),
      el('button', { type: 'button', class: 'snb', 'data-act': 'stamp', text: tr('Stamp my design'), onclick: () => { note.remove(); confirm(host, ctx, null, after); } }),
      el('button', { type: 'button', class: 'snb', 'data-act': 'carry', text: tr('Carry on without it'), onclick: () => note.remove() }));
    const page = host.querySelector('.pg') || host;
    page.insertBefore(note, page.firstChild.nextSibling || null);   /* under the page's heading; nothing is blocked */
    return true;
  }
  /* what is sealed: the plan's rows and answers, and the word list the questions used (its id and version: the first study's, field.js
     used()), so the plan can always be read in the words it was written in. The fields the user ticked are not in it: that is a
     choice of fields, not part of the plan. */
  /* a copy of the answers; the background and aims are kept trimmed, and left out when empty, so a plan without them has the record it always had */
  function cleanAnswers(answers) {
    const o = JSON.parse(JSON.stringify(answers)), t = k => (typeof o[k] === 'string' ? o[k].trim().slice(0, 2000) : '');
    const st = PL() && PL().story ? PL().story(o) : { background: t('background'), aims: t('aims') };   /* plan.js not loaded (a page or check that seals without it) */
    for (const k of ['background', 'aims']) { if (st[k]) o[k] = st[k]; else delete o[k]; }
    if (o.layout && (!o.layout.cells || !Object.keys(o.layout.cells).length)) delete o.layout;
    return o;
  }
  function recordOf(p, list, filled) {
    const u = root.TallyField && root.TallyField.used ? root.TallyField.used(p.id) : null;
    /* the name set at the time of sealing, one line, only when there is one: a plan sealed before this has no such field and verifies as it always did */
    const who = root.TallyDash && root.TallyDash.name ? String(root.TallyDash.name() || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) : '';
    return {
      kind: 'tally-plan', version: 1, trial: true, project: p.name, title: p.title,
      plan: Object.fromEntries(list.map(([k, v]) => [k, v])),
      answers: cleanAnswers(p.plan.answers),
      ...(u ? { pack: { id: u.pack, version: u.version } } : {}),
      ...(who ? { person: who } : {}),
      /* the rules themselves and their own SHA-256 (engine seal_value_rules), only when set: a plan without them verifies as it always did */
      ...(p.plan.valueRules && Array.isArray(p.plan.valueRules.rules) && p.plan.valueRules.rules.length ? { valueRules: JSON.parse(JSON.stringify(p.plan.valueRules)) } : {}),
      sealedAt: new Date().toISOString(), dataEntered: filled,
    };
  }
  const META_HOLDS = new Set(['Group', 'ID', 'Animal code', 'Holder', 'Calculated']);
  function countEntered(sheet) {
    let filled = 0;
    if (sheet && Array.isArray(sheet.cols)) {
      const mCols = (sheet.meta && Array.isArray(sheet.meta.cols)) ? sheet.meta.cols : [];
      sheet.cols.forEach((col, j) => {
        const h = mCols[j] && mCols[j].holds ? String(mCols[j].holds) : '';
        if (h && META_HOLDS.has(h)) return;
        for (const v of (col.cells || [])) if (String(v == null ? '' : v).trim()) filled++;
      });
    }
    return filled;
  }
  async function seal(p, list) {
    if (!root.TallySeal) { const e = new Error('no seal'); e.code = 'no-webcrypto'; throw e; }
    const keyWhy = root.TallyPlanAllocation && root.TallyPlanAllocation.sealBlock(p.plan.answers);   // plan-allocation hook: no sealing until the Key is saved and checked
    if (keyWhy) { const e = new Error(keyWhy); e.code = 'key-not-saved'; throw e; }
    const sheet = root.TallyApp.table(), X = root.TallySheet;
    const filled = countEntered(sheet);
    const record = recordOf(p, list, filled);
    void X;
    const fp = await root.TallySeal.fingerprint(record);
    p.plan.sealed = { record, sha256: fp.sha256, at: record.sealedAt };
  }
  const shortFp = h => h.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
  function stamp() {
    return el('div', { class: 'stamp', svg: `<svg viewBox="0 0 160 160" aria-hidden="true"><defs><path id="arc" d="M 24 80 A 56 56 0 0 1 136 80"/></defs><circle cx="80" cy="80" r="74" fill="#f4f7fc" stroke="#1d3a8a" stroke-width="3"/><circle cx="80" cy="80" r="54" fill="#ffffff" stroke="#1d3a8a" stroke-width="1.5" stroke-dasharray="3 2"/><text font-size="14" font-weight="700" letter-spacing="3" fill="#1d3a8a"><textPath href="#arc" startOffset="50%" text-anchor="middle">${tr('SEALED')}</textPath></text><text x="80" y="88" text-anchor="middle" font-size="24" font-weight="700" fill="#1d3a8a">Tally</text></svg>` });
  }
  /* The blank sheet's columns and rows, one model for the CSV and the printed page. With an allocation (plan answers: allocation,
     measureOrder) the rows follow the measuring order and carry the blinded Code and never a group name; without one they are the planned
     rows with the planned group names and the note says the allocation has not been run. */
  function blankSheetModel(p) {
    const a = (p && p.plan && p.plan.answers) || {};
    const S = p && p.plan && p.plan.sealed;
    const rec = (S && S.record) || {};
    const pl = rec.plan || {};
    const flow = a.flow || {};
    const shared = a.share === 'yes';
    const sexesBoth = !!(flow.answers && flow.answers.o_sex && flow.answers.o_sex.id === 'both');
    const hasStart = !!(flow.choice && flow.choice.start);
    const measRaw = String(pl['Primary measure'] || a.measure || tr('Measurement')).trim();
    const baseName = measRaw.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, '_');
    const sec = flow.choice && flow.choice.several && Array.isArray(flow.choice.several.items) ? flow.choice.several.items : [];
    const measures = [measRaw];
    for (const it of sec) {
      if (!it || it.role === 'main') continue;
      const nm = String(it.name || it.label || '').trim().slice(0, 80);
      if (nm && !measures.includes(nm)) measures.push(nm);
    }
    const holderCol = shared ? (String(a.holder || 'Cage').trim().replace(/^[a-z]/, c => c.toUpperCase()).replace(/\s+/g, '_') + '_ID') : '';
    const al = a.allocation && Array.isArray(a.allocation.list) && a.allocation.list.length ? a.allocation : null;
    const tail = [...(hasStart ? ['Start_' + baseName] : []), ...measures];
    let hdr, rows = [], allocated = !!al;
    if (al) {
      const ord = new Map((((a.measureOrder && a.measureOrder.list) || [])).map(x => [String(x.id), x.order]));
      const flat = al.list.flatMap(x => (Array.isArray(x.units) && x.units.length
        ? x.units.map(u => ({ unit: u, holder: x.holder || x.id, code: (x.unitCodes || {})[u] || '', stratum: x.stratum, order: ord.get(String(u)) != null ? ord.get(String(u)) : ord.get(String(x.id)) }))
        : [{ unit: x.id, holder: x.holder || '', code: x.code || '', stratum: x.stratum, order: ord.get(String(x.id)) }]));
      const hasOrder = flat.some(x => x.order != null), hasHolder = !!holderCol || flat.some(x => x.holder);
      const hasSex = sexesBoth || flat.some(x => x.stratum);
      if (hasOrder) flat.sort((x, y) => (x.order == null ? 1e9 : x.order) - (y.order == null ? 1e9 : y.order));
      hdr = [...(hasOrder ? ['Measuring_order'] : []), 'Subject_ID', ...(hasHolder ? [holderCol || 'Holder_ID'] : []), ...(hasSex ? ['Sex'] : []), 'Code', ...tail, 'Notes'];
      rows = flat.map(x => [...(hasOrder ? [x.order == null ? '' : x.order] : []), x.unit, ...(hasHolder ? [x.holder || ''] : []), ...(hasSex ? [x.stratum || ''] : []), x.code, ...tail.map(() => ''), '']);
    } else {
      const groups = Array.isArray(a.groups) && a.groups.length >= 2 ? a.groups.slice() : [tr('Control'), tr('Treatment')];
      const perCage = Math.max(1, Number(a.per) || (shared ? 3 : 1));
      const flowN = flow.answers && flow.answers.o_about ? Number(flow.answers.o_about.n) : 0;
      const perGrp = Number(a.perGroup) || Number(a.plannedN) || (flowN ? Math.max(1, Math.round(flowN / groups.length)) : (shared ? 4 : 6));
      const totalPerGrp = shared ? (perGrp <= 20 && flowN && Math.abs(flowN - perGrp * groups.length) <= groups.length ? perGrp : perGrp * perCage) : perGrp;
      hdr = ['Subject_ID', ...(holderCol ? [holderCol] : []), ...(sexesBoth ? ['Sex'] : []), 'Group', ...tail, 'Notes'];
      let subjIdx = 1, cageIdx = 1;
      for (const g of groups) {
        const cagesHere = shared ? Math.max(1, Math.ceil(totalPerGrp / perCage)) : totalPerGrp;
        for (let c = 0; c < cagesHere; c++) {
          const cid = shared ? 'C' + String(cageIdx++).padStart(2, '0') : '';
          const countInCage = shared ? Math.min(perCage, totalPerGrp - c * perCage) : 1;
          const sexVal = sexesBoth ? (c % 2 === 0 ? 'F' : 'M') : '';
          for (let m = 0; m < countInCage; m++) rows.push([String(subjIdx++).padStart(3, '0'), ...(holderCol ? [cid] : []), ...(sexesBoth ? [sexVal] : []), g, ...tail.map(() => ''), '']);
        }
      }
    }
    return { hdr, rows, allocated, title: String((p && (p.title || p.name)) || ''), note: allocated ? '' : tr('The allocation has not been run yet: these are the planned rows and group names, not randomized or blinded.') };
  }
  function blankDatasheetCsv(p) {
    const m = blankSheetModel(p);
    const D = root.TallyData;
    const guard = s => {
      if (D && D.safeCell) return D.safeCell(s);
      return /^[\s]*[=+@\t\r]/.test(s) || (/^[\s]*-/.test(s) && !/^[\s]*-\d/.test(s)) ? "'" + s : s;
    };
    const csvCell = v => { const s = guard(String(v ?? '')); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [m.hdr, ...m.rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  /* the printable page: DOM built with el and text only (never HTML strings); the grid and row height are in plan-allocation.css */
  function blankSheetNodes(p) {
    const m = blankSheetModel(p), { el } = root.UI;
    return [
      el('h1', { class: 'bds-title', text: m.title || tr('Data sheet') }),
      el('p', { class: 'bds-meta', text: tr('Date: ____________   Experimenter: ____________________') }),
      m.note ? el('p', { class: 'bds-note', text: m.note }) : null,
      el('table', { class: 'bds' }, el('thead', {}, el('tr', {}, m.hdr.map(h => el('th', { text: h })))),
        el('tbody', {}, m.rows.map(r => el('tr', {}, r.map(c => el('td', { text: String(c == null ? '' : c) })))))),
    ].filter(Boolean);
  }
  function printBlankSheet(p) {
    const { el } = root.UI, sheet = el('div', { id: 'al-print', class: 'bds-page' }, ...blankSheetNodes(p));
    document.body.append(sheet); document.body.classList.add('al-printing');
    const done = () => { document.body.classList.remove('al-printing'); sheet.remove(); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    root.print();
  }
  function seedDatasheetFromPlan(p) {
    const A = root.TallyApp, D = root.TallyData;
    if (!A || !A.table || !A.setTable || !D || !D.tableFromText) return;
    const cur = A.table();
    if (cur && Array.isArray(cur.cols) && countEntered(cur) > 0) return;
    const csv = blankDatasheetCsv(p);
    const parsed = D.tableFromText(csv, (p && p.name) || 'Study', { header: true });
    if (!parsed || !parsed.cols || !parsed.cols.length) return;
    const m = blankSheetModel(p);
    const a = (p && p.plan && p.plan.answers) || {};
    const unitStr = String(a.unit || '').trim();
    const colsMeta = parsed.cols.map(c => {
      const n = String(c.name || '').trim();
      if (n === 'Subject_ID' || n === 'Measuring_order') return { holds: 'ID' };
      if (/_ID$/i.test(n) && n !== 'Subject_ID') return { holds: 'Holder' };
      if (n === 'Group' || n === 'Code') return { holds: 'Group' };
      if (n === 'Sex') return { holds: 'Group' };
      if (/^Start_/i.test(n)) return { holds: 'Baseline', unit: unitStr };
      if (n === 'Notes') return { holds: 'Note' };
      return { holds: 'Measurement', unit: unitStr };
    });
    parsed.meta = Object.assign({ marks: {} }, parsed.meta || {}, { cols: colsMeta });   // marks too: the grid reads them on its first draw
    A.setTable(parsed, 'new');
  }
  function downloadBlankDatasheet(p, A) {
    const csv = blankDatasheetCsv(p);
    const fn = `${(p && p.name || 'study').replace(/[^\w -]+/g, '_')}_blank_datasheet.csv`;
    if (A && A.saveFile) A.saveFile(fn, csv, 'text/csv');
    else {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = u; a.download = fn; a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1500);
    }
  }
  /* Auto-map unlabelled datasheet columns to the sealed plan's exact handover roles and jump straight to Result */
  function autoMapSheetToSealedPlan(t, p) {
    const X = root.TallySheet;
    if (!t || !Array.isArray(t.cols) || !t.cols.length || !p || !p.plan) return;
    if (X && X.ensure) X.ensure(t);
    const existingCols = t.meta && t.meta.labels && Array.isArray(t.meta.labels.cols) ? t.meta.labels.cols : [];
    const alreadyMapped = existingCols.some(c => c && c.role === 'given') && existingCols.some(c => c && c.role === 'measure');
    if (alreadyMapped) return;
    const a = p.plan.answers || {};
    const S = p.plan.sealed;
    const pl = (S && S.record && S.record.plan) || {};
    const plannedGroups = (Array.isArray(a.groups) ? a.groups : []).map(g => String(g).trim().toLowerCase());
    const primaryMeas = String(pl['Primary measure'] || a.measure || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const holderWord = String(a.holder || 'cage').trim().toLowerCase();
    const NUM_RE = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
    const nCols = t.cols.length;
    const stats = t.cols.map((col, j) => {
      const nm = String(col.name || '').trim();
      const vals = (col.cells || []).slice(0, t.rows).map(v => String(v ?? '').trim()).filter(Boolean);
      const numCnt = vals.filter(v => NUM_RE.test(v)).length;
      const isNum = vals.length >= 2 && numCnt / vals.length >= 0.8;
      const uniq = [...new Set(vals)];
      const lowUniq = new Set(uniq.map(v => v.toLowerCase()));
      const grpOverlap = plannedGroups.filter(g => lowUniq.has(g)).length;
      return { j, nm, low: nm.toLowerCase(), isNum, n: vals.length, uniq, grpOverlap };
    });
    const used = new Set();
    const mapped = Array.from({ length: nCols }, () => ({ role: 'none' }));
    /* 1. Group (given) column: prefer exact overlap with sealed plan's group names, else Group/Treatment column */
    const grpNameRe = /(?:^|[\s_-])(group|treat|treatment|diet|dose|cond|condition|arm)(?:[\s_-]|$)/i;
    const grpCand = stats.filter(s => !s.isNum && s.uniq.length >= 2 && s.uniq.length <= 20)
      .sort((x, y) => (y.grpOverlap - x.grpOverlap) || ((grpNameRe.test(y.nm) ? 1 : 0) - (grpNameRe.test(x.nm) ? 1 : 0)))[0];
    if (grpCand) { mapped[grpCand.j] = { role: 'given' }; used.add(grpCand.j); }
    /* 2. Holder (cage/vial/pot) column (underscore-safe: matches Cage_ID, Vial_No, etc.) */
    const holdRe = new RegExp(`(?:^|[\\s_-])(${holderWord.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}|cage|vial|box|pot|tank|batch|plate|container)(?:[\\s_-]|$)`, 'i');
    const holdCand = stats.find(s => !used.has(s.j) && holdRe.test(s.nm));
    if (holdCand) { mapped[holdCand.j] = { role: 'holder' }; used.add(holdCand.j); }
    /* 3. Sex / blocking columns (allow for) */
    for (const s of stats) {
      if (used.has(s.j) || s.isNum) continue;
      if (/(?:^|[\s_-])(sex|gender)(?:[\s_-]|$)/i.test(s.nm)) { mapped[s.j] = { role: 'kind', compare: 'allow' }; used.add(s.j); }
      else if (/(?:^|[\s_-])(shelf|block|room|rack|run|litter)(?:[\s_-]|$)/i.test(s.nm)) { mapped[s.j] = { role: 'above', compare: 'allow' }; used.add(s.j); }
    }
    /* 4. Subject ID column (underscore-safe: catches numeric Subject_ID 001..036 too!) */
    const idRe = /(?:^|[\s_-])(subject|animal|mouse|mice|larva|fly|sample|patient|participant|id)(?:[\s_-]?(id|code|no|num))?(?:[\s_-]|$)/i;
    const idCand = stats.find(s => !used.has(s.j) && idRe.test(s.nm) && s.uniq.length >= Math.max(3, s.n * 0.85))
      || stats.find(s => !used.has(s.j) && !s.isNum && s.uniq.length >= Math.max(4, s.n * 0.85));
    if (idCand) { mapped[idCand.j] = { role: 'id' }; used.add(idCand.j); }
    /* 5. Starting / baseline covariate column (when plan allows for start value) */
    const startCand = stats.find(s => !used.has(s.j) && s.isNum && /^(start|baseline|initial|pre[_ -])/i.test(s.nm));
    if (startCand) { mapped[startCand.j] = { role: 'covariate', compare: 'allow' }; used.add(startCand.j); }
    /* 6. Primary measurement column */
    const measCands = stats.filter(s => !used.has(s.j) && s.isNum);
    const measCand = measCands.find(s => primaryMeas && s.low.replace(/[_-]+/g, ' ').includes(primaryMeas)) || measCands[measCands.length - 1] || null;
    if (measCand) {
      const um = /\(([^()]{1,20})\)\s*$/.exec(measCand.nm);
      mapped[measCand.j] = { role: 'measure', unit: um ? um[1].trim() : (a.unit || ''), sort: 'number' };
      used.add(measCand.j);
    }
    /* Persist to both meta.labels (handover) and meta.cols (sheet header badges) */
    t.meta.labels = {
      sheet: Object.assign({}, (t.meta.labels && t.meta.labels.sheet) || {}, {
        layout: 'long',
        differs: 'given',
        together: a.share === 'yes',
        reached: a.whole === 'yes' ? 'holder' : 'each',
      }),
      cols: mapped,
    };
    if (Array.isArray(t.meta.cols)) {
      for (let j = 0; j < nCols; j++) {
        if (!t.meta.cols[j]) continue;
        if (mapped[j].role === 'given') t.meta.cols[j].holds = 'Group';
        else if (mapped[j].role === 'measure') t.meta.cols[j].holds = 'Measurement';
        else if (mapped[j].role === 'id') t.meta.cols[j].holds = 'Animal code';
      }
    }
  }
  function runSealedPlan(p, go) {
    const A = root.TallyApp, X = root.TallySheet, G = root.Grid;
    if (!p || !p.plan || !p.plan.sealed) return false;
    const t = A && A.table ? A.table() : null;
    if (t && X && X.pending && X.pending(t)) { X.confirm(t); if (A.changed) A.changed(); }
    const NUM_RE = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
    const hasNumbers = !!(t && Array.isArray(t.cols) && t.cols.some(c => (c.cells || []).slice(0, t.rows).filter(v => NUM_RE.test(String(v ?? ''))).length >= 2));
    const nav = v => { if (typeof go === 'function') go(v); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go(v); else if (A && A.show) A.show(v); };
    if (!hasNumbers) {
      nav('data');
      if (A && A.say) A.say(tr('Paste or open your data in the datasheet first, then click Run sealed plan.'), 'warn');
      return false;
    }
    autoMapSheetToSealedPlan(t, p);
    if (A && A.changed) A.changed();
    if (G && G.render) G.render(true);
    nav('result');
    return true;
  }
  /* a plan made when the datasheet already held values gets no seal words, only the day it was written (Daniel, 28 Nov
     2026): nothing here may read as a plan registered before the data */
  function writtenOn(at) {
    const d = new Date(at);
    return Number.isNaN(d.getTime()) ? tr('Plan written') : tr('Plan written on {date}', { date: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) });
  }
  /* why the last try gave no trusted time, by project, until the next try (not kept: the trial has no waiting list) */
  const notYet = new Map();
  /* sealed files whose time was asked for and checked (requestStamp's checks) in this session: saved as they are at once */
  const fresh = new WeakSet();
  function sealedPage(host, ctx) {
    const p = ctx.project, S = p.plan.sealed, r = S.record || {}, T = root.TallyTrustedTime;
    const when = t => { try { return new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
    const list = r.plan && typeof r.plan === 'object' ? Object.entries(r.plan).filter(([, v]) => typeof v === 'string') : [];
    /* a stored trusted time is shown only once it has been checked again (trusted-time.js checkStored) */
    const stamped = !!(T && S.stamp && S.stamp.file), timeLine = stamped ? el('div', { class: 'tt' }) : null;
    const row = T ? stampRow(host, ctx, stamped) : null;
    /* the saved file holds the kept time only once it has passed its check: a time stamped and checked in this session at
       once, one kept from before only after checkStored; until then, and once it fails, the plan itself (review SR1, SR2-1) */
    let kept = stamped && fresh.has(S.stamp.file);
    const file = () => stamped && kept ? root.TallyStamp.fileText(S.stamp.file) : root.TallySeal.canonicalText(r);
    let pending = stamped;
    const checked = stamped ? T.checkStored(S).then(c => { kept = c.ok; pending = false; return c; }) : null;
    const save = () => ctx.A.saveFile(`${(p.name || 'plan').replace(/[^\w -]+/g, '_')} ${r.dataEntered ? 'plan' : 'sealed plan'}.json`, file(), 'application/json');
    const layState = r.answers && r.answers.layout && root.OscailLayoutGrid ? root.OscailLayoutGrid.createState(r.answers.layout) : null;
    const laySvgs = layState && Object.keys(layState.cells).length
      ? el('div', { class: 'laysvg' },
          el('h2', { text: tr('Sealed experimental layout') }),
          el('div', { class: 'laysvg-grid' }, el('div', { class: 'laysvg-item', svg: root.OscailLayoutGrid.toSvg(layState) })))
      : null;
    /* the small (i) beside "Pre-sealed experiment design": one plain sentence opens under it */
    const sealInfo = () => {
      const name = tr('Pre-sealed experiment design');
      let line = null, box = null;
      const b = el('button', { type: 'button', class: 'opi alopi', 'aria-expanded': 'false', 'aria-label': tr('About {t}', { t: name }), title: tr('About {t}', { t: name }),
        onclick: e => {
          if (e && e.preventDefault) e.preventDefault();
          if (line) { line.remove(); line = null; } else { line = el('span', { class: 'alinfo', text: tr('Your study plan and analysis choices were locked and timestamped before results were collected or analysed.') }); if (box && box.append) box.append(line); }
          if (b.setAttribute) b.setAttribute('aria-expanded', line ? 'true' : 'false');
        } },
        I ? el('span', { class: 'i', svg: I.svg('info') }) : el('span', { text: 'i' }));
      box = el('span', { class: 'sealinfo' }, b);
      return box;
    };
    const hasData = !!(root.TallyApp && root.TallyApp.table && countEntered(root.TallyApp.table()) > 0);
    const nextBar = !r.dataEntered ? el('div', { class: 'seal-next' },
      el('button', { type: 'button', class: hasData ? 'btn' : 'btn primary big', 'data-act': 'enter-data', text: tr('Enter data in Datasheet'), onclick: () => { seedDatasheetFromPlan(p); if (ctx && ctx.go) ctx.go('data'); else if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('data'); } }),
      el('button', { type: 'button', class: hasData ? 'btn primary big' : 'btn', 'data-act': 'run-sealed', text: tr('Run sealed plan'), onclick: () => runSealedPlan(p, ctx && ctx.go) }),
      el('button', { type: 'button', class: 'btn', 'data-act': 'blank-csv', text: tr('Download blank datasheet (.csv)'), onclick: () => downloadBlankDatasheet(p, ctx && ctx.A) }),
      el('button', { type: 'button', class: 'btn', 'data-act': 'blank-print', text: tr('Print blank data sheet'), onclick: () => printBlankSheet(p) })) : null;
    host.replaceChildren(el('div', { class: 'pg plan sealed' },
      el('h1', { text: p.title }),
      el('div', { class: 'cols' }, rec(withFamily(list, r.answers)),
        el('div', { class: 'stampcol' }, r.dataEntered ? null : stamp(),
          el('div', { class: 'sl' },
            r.dataEntered ? el('div', { text: writtenOn(S.at) }) : el('div', {}, tr('Pre-sealed experiment design'), sealInfo(), el('small', { text: when(S.at) })),
            r.person ? el('div', {}, tr('Name'), el('small', { text: String(r.person) })) : null,
            el('div', {}, tr('Fingerprint'), el('small', { text: shortFp(String(S.sha256 || '')) })),
            timeLine,
            el('div', {}, stamped || notYet.has(p.id) ? tr('Local seal (not externally signed)') : tr('Local seal (no external time-stamp)')),
            el('button', { type: 'button', class: 'lnk', text: r.dataEntered ? tr('Save the plan') : tr('Save the sealed plan'), onclick: () => pending && !kept ? checked.then(save) : save() })),
          row)),
      nextBar,
      laySvgs));
    if (checked) checked.then(c => {
      timeLine.replaceChildren(...(c.ok ? [tr('Trusted time'), el('small', { text: tr('{time}, from {service}', { time: T.when(c.time), service: c.service }) })]
        : [tr('Not time-stamped yet'), el('small', { text: tr('The time kept with this plan did not pass the check.') })]));
      if (!c.ok) row.offer();
    });
  }
  /* the certificate of the trusted time (seal/certificate.mjs): what the page holds, printed; the time is certified only after it passes its check again */
  async function certificate(ctx) {
    const S = ctx.project.plan.sealed, T = root.TallyTrustedTime, X = root.TallyStamp, c = await T.checkStored(S);
    X.printCertificate(X.certificateContent({ title: (S.record && S.record.title) || ctx.project.title, project: (S.record && S.record.project) || ctx.project.name, fingerprint: S.sha256, sealedAt: S.at,
      state: c.ok ? 'verified' : S.stamp ? 'unchecked' : 'none', time: c.time, service: c.service, token: !!(S.stamp && S.stamp.file) }, (x, v) => tr(x, v)), document, root);
  }
  /* the trusted time: stamp, or say why not yet; check a stamp (trusted-time.js) */
  function stampRow(host, ctx, stamped) {
    const T = root.TallyTrustedTime, p = ctx.project, S = p.plan.sealed, why = notYet.get(p.id);
    const go = () => el('button', { type: 'button', class: 'lnk', text: tr('Stamp with a trusted time'), onclick: async ev => {
      let r;
      const b = ev.currentTarget;
      try { r = await T.stampPlan(S, async () => { const yes = await T.consent('plan'); if (yes) { b.disabled = true; b.textContent = tr('Asking for a trusted time…'); } return yes; }); }
      catch { r = { ok: false, reason: 'error' }; }
      if (r.ok) { S.stamp = { file: r.file, service: r.service }; fresh.add(r.file); notYet.delete(p.id); ctx.save(); }
      else if (r.reason !== 'declined') notYet.set(p.id, T.notYet(r));
      sealedPage(host, ctx);
    } });
    const row = el('div', { class: 'stl' },
      why && !stamped ? el('div', {}, tr('Not time-stamped yet'), el('small', { text: why })) : null,
      stamped ? el('button', { type: 'button', class: 'lnk', text: tr('Check this stamp'), onclick: () => T.check() }) : go(),
      stamped && root.TallyStamp.printCertificate ? el('button', { type: 'button', class: 'lnk', text: tr('Print certificate'), onclick: () => certificate(ctx) }) : null);
    row.offer = () => row.append(go());   /* a kept time that fails its check: the plan can be stamped again */
    return row;
  }

  root.TallyPlanSeal = { sizeLine, sizePage, sizingOf, planOf, confirm, remind, sealedPage, writtenOn, planningGroups, items, curve, recordOf, readPaste, workedOut, sdText, measureOf, blankDatasheetCsv, blankSheetModel, blankSheetNodes, printBlankSheet, downloadBlankDatasheet, seedDatasheetFromPlan, runSealedPlan, autoMapSheetToSealedPlan, assumeLabel: (id, a) => tr(ASSUME_WORDS[id] || 'an assumption of the method', { holders: a.holders || PL().holdersName(a) }) };
})(typeof globalThis !== 'undefined' ? globalThis : this);

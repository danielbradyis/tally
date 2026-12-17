/* Tally session tester: how the study is run (build job F, 12 November 2026; audit items 7, 8 and 9 of
   "2026-11-11 What Tally collects but does not use (audit).md"). An early look at the results, losses and exclusions,
   and how the sides were formed and who knew. What each answer changes in the analysis, the power and the wording of
   the result; the rules and their sources are in choice-map.md, "How the study is run".
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const S = G.Stats;

  /* ---- group-sequential boundaries ----
     Two-sided, symmetric boundaries for looks at information fractions t (increasing, the last 1), spending alpha by
     spend(t). Recursive numerical integration of the score process (Armitage, McPherson and Rowe 1969; Jennison and
     Turnbull 2000, chapter 19): at each look the continuation region carries a density on a grid, and the boundary c_k
     is found by bisection so that the chance of first crossing at look k is spend(t_k) - spend(t_(k-1)).
     Returns [{ t, z, p }], p the nominal two-sided level at that look (2 (1 - Phi(z))). */
  const phi = x => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  const Phi = x => S.normCdf(x);
  function boundaries(ts, spend, opt) {
    const M = (opt && opt.grid) || 801, out = [];
    let grid = null, dens = null, spent = 0, prevT = 0;
    for (let k = 0; k < ts.length; k++) {
      const t = ts[k], target = spend(t) - spent, dt = t - prevT, sd = Math.sqrt(dt);
      // the chance, from the density carried forward, that |Z_k| > c (S_k = Z_k sqrt(t)), and the new density
      const cross = c => {
        const b = c * Math.sqrt(t);
        if (!grid) return 2 * (1 - Phi(b / sd));
        let p = 0;
        for (let i = 0; i < grid.length; i++) p += dens[i] * (1 - Phi((b - grid[i]) / sd) + Phi((-b - grid[i]) / sd));
        return p;
      };
      let lo = 0, hi = 12;
      for (let it = 0; it < 100; it++) { const mid = (lo + hi) / 2; if (cross(mid) > target) lo = mid; else hi = mid; }
      const c = (lo + hi) / 2;
      out.push({ t, z: c, p: 2 * (1 - Phi(c)) });
      if (k === ts.length - 1) break;
      // carry the density of S_k on (-b, b) forward, as weights for the trapezoidal rule
      const b = c * Math.sqrt(t), h = 2 * b / (M - 1), ng = Array.from({ length: M }, (_, i) => -b + i * h), nd = new Array(M).fill(0);
      for (let j = 0; j < M; j++) {
        let f = 0;
        if (!grid) f = phi(ng[j] / sd) / sd;
        else for (let i = 0; i < grid.length; i++) f += dens[i] * phi((ng[j] - grid[i]) / sd) / sd;
        nd[j] = f * h * (j === 0 || j === M - 1 ? 0.5 : 1);
      }
      grid = ng; dens = nd; spent += target; prevT = t;
    }
    return out;
  }
  // The O'Brien-Fleming-type spending function of Lan and DeMets (1983): alpha(t) = 2 (1 - Phi(z / sqrt(t))), which
  // spends the whole two-sided level at t = 1 when z = Phi^-1(1 - level / 2).
  const obfSpend = z => t => (t <= 0 ? 0 : 2 * (1 - Phi(z / Math.sqrt(Math.min(1, t)))));

  /* ---- the answers, normalised ----
     raw: the ids of the answers to the screens that were shown (engine.js conductFacts()), null when not shown.
     The number lost is read from the typed text: a whole number ("2", "about 3"), or a share ("10%"); anything else
     counts as not given. */
  function lostFrom(text) {
    const t = String(text || '').slice(0, 60).replace(/(\d),(\d{3})/g, '$1$2'), pc = t.match(/(\d+(?:\.\d+)?)\s*%/);
    if (pc) { const v = Number(pc[1]); return v > 0 && v < 100 ? { share: v / 100 } : null; }
    const m = t.match(/\d+/); if (!m) return null;
    const v = Number(m[0]); return v > 0 && v < 1e6 ? { n: v } : null;
  }
  function facts(raw) {
    const r = raw || {}, f = { plan: !!r.plan, cross: !!r.cross, people: !!r.people, words: r.words || {} };
    f.look = r.interim === 'yes' ? (['safety', 'stop', 'more', 'both', 'nd'].includes(r.interimWhat) ? r.interimWhat : 'nd') : r.interim === 'nd' ? 'undecided' : null;
    f.drop = r.drop === 'some' ? Object.assign({ known: false }, lostFrom(r.dropText)) : r.drop === 'ns' ? { unsure: true } : null;
    if (f.drop && (f.drop.n || f.drop.share)) f.drop.known = true;
    f.linked = r.drop === 'some' ? (r.linked || 'ns') : null;
    f.excl = r.otherExcl === 'yes' ? (r.exclLink || 'ns') : r.otherExcl === 'nd' ? 'undecided' : null;
    f.removedData = r.removedData || null; f.stop = r.stop || null;
    // how the sides were formed: drawn at random (Tally draws, or it was drawn), chosen, set by something else, not known
    f.alloc = r.cross ? (r.order === 'me' ? 'chosen' : r.order === 'tally' ? 'random' : null)
      : r.pick === 'tally' ? 'random' : r.pick === 'me' ? 'chosen' : r.pickDone === 'random' ? 'random' : r.pickDone === 'chose' ? 'chosen' : r.pickDone === 'set' ? 'set' : r.pickDone === 'ns' ? 'unknown' : null;
    f.conceal = f.alloc === 'random' ? (r.conceal || null) : null;
    // who knew which had what: yes, partly (the measurer only, fly row 8), no (codes), or not sure; null when not asked
    const knew = v => (v === 'yes' ? 'yes' : v === 'partly' ? 'partly' : v === 'codes' || v === 'no' ? 'no' : v === 'ns' ? 'ns' : null);
    f.knew = { measurer: knew(r.codes), analyst: knew(r.analyst), carers: knew(r.carers), subjects: knew(r.aware) };
    f.chosen = r.chosen || null;
    return f;
  }

  // Losses or exclusions that could be linked to what is given: the answers that make the sensitivity analysis due.
  const linkedOf = f => f.linked === 'yes' || f.linked === 'ns' || f.excl === 'yes' || f.excl === 'ns' || f.removedData === 'drop' || f.stop === 'remove';

  /* ---- the early look (audit item 7) ----
     The rule (choice-map.md, "How the study is run"; QUESTIONS.md, 12 November 2026, both reviewers): one look,
     when half the planned units on each side are measured, the threshold recomputed at the actual fraction; the
     Lan-DeMets O'Brien-Fleming-type spending function at one-sided 0.025 on each side, symmetric (gsDesign sfLDOF,
     test.type 2; rpact asOF, two-sided 0.05); efficacy only. Given only for a comparison of two sides by a test with
     one degree of freedom that reads a number, a score or one value per holder; a yes or no, a category, a time until
     something happens and three or more sides get no stopping rule here. */
  const SEQ = ['welch', 'pairedt', 'mannwhitney', 'wilcoxon', 'ancova', 'additive', 'xover', 'xoverrank', 'logwelch', 'logxover'];   // job J: the crossover with the period
  const Z_SIDE = 2.241402727604947;   // Phi^-1(1 - 0.025 / 2): sfLDOF at one-sided 0.025
  const spendB = t => (t <= 0 ? 0 : 4 * (1 - Phi(Z_SIDE / Math.sqrt(Math.min(1, t)))));
  const lookUnits = m => Math.ceil(m / 2);
  const BCACHE = {};
  function lookRule(f, ch, plannedUnits) {
    if (!f.look) return null;
    if (f.look === 'undecided') return { kind: 'undecided' };
    if (f.look === 'safety') return { kind: 'plain' };
    const ok = ch && ch.id && !ch.describe && SEQ.includes(ch.id) && (ch.k === 2 || !ch.k);
    if (!ok) return { kind: 'unavailable', test: ch && ch.id };
    const look = plannedUnits.map(lookUnits), t = look.reduce((a, b) => a + b, 0) / plannedUnits.reduce((a, b) => a + b, 0);
    const key = t.toFixed(12), b = BCACHE[key] || (BCACHE[key] = boundaries([t, 1], spendB));
    return { kind: 'sequential', why: f.look, look, planned: plannedUnits, t, z: [b[0].z, b[1].z], p: [b[0].p, b[1].p] };
  }

  /* ---- losses (audit item 8) ----
     plan: the number lost on each side, from the typed number (or share of all), spread evenly with the remainder on
     the later sides (the side named last is what is given), and never so many that a side keeps fewer than 2. */
  function lossPlan(f, sizes) {
    if (!f.drop || !f.drop.known) return null;
    const total = sizes.reduce((a, b) => a + b, 0), k = sizes.length;
    let L = f.drop.n != null ? f.drop.n : Math.round(f.drop.share * total);
    if (!(L > 0)) return null;
    const per = sizes.map((_, i) => Math.floor(L / k) + (i >= k - (L % k) ? 1 : 0));
    const capped = per.map((x, i) => Math.max(0, Math.min(x, sizes[i] - 2)));
    return { per: capped, asked: L, capped: capped.some((x, i) => x !== per[i]), share: f.drop.share || null };
  }
  const STATUS = 'status';
  // Marks the planned losses in a made-up dataset: a status column, and the values blanked. Its own random stream, so
  // the values themselves are those of the dataset without losses. A time until something happens is censored at a
  // time drawn over the follow-up, unless its event came first (then nothing is lost).
  function prepare(d, spec) {
    const lost = spec && spec.conduct && spec.conduct.lost;
    if (!lost || !lost.some(x => x > 0)) return d;
    const g = S.rng(((spec.seed >>> 0) ^ 0x4c4f5354) >>> 0), cols = d.columns.concat([STATUS]), rows = d.rows.map(r => r.concat(['measured']));
    const c = n => cols.indexOf(n), si = c('side'), ti = c('time'), ei = c('event'), st = cols.length - 1;
    // deaths seen at checks (engine wiring 2, code review): a loss censors at the last check before it; a death found at
    // a check at or before the loss came first, so nothing is lost
    const lai = c('last seen alive'), fdi = c('found dead'), chk = spec.checks === 'daily' ? 1 : spec.checks === 'days23' ? 3 : 0;
    const sides = si < 0 ? [null] : spec.sides;
    sides.forEach((s, i) => {
      const idx = rows.map((r, j) => j).filter(j => si < 0 || rows[j][si] === s), want = Math.min(lost[i] || 0, idx.length);
      for (let k = 0; k < want; k++) { const j = k + g.int(idx.length - k); [idx[k], idx[j]] = [idx[j], idx[k]]; }
      idx.slice(0, want).sort((a, b) => a - b).forEach(j => {
        const r = rows[j];
        if (lai >= 0 && fdi >= 0 && chk) { const F = spec.followUp || 2 * spec.typical, u = g.double() * F, la = r[lai], fd = r[fdi], cut = Math.floor(u / chk) * chk;
          if (fd !== '' && fd <= u) return;
          if (fd !== '' || cut < la) { r[lai] = Math.min(la, cut); r[fdi] = ''; r[st] = 'lost'; } return; }
        if (ti >= 0) { const F = spec.followUp || 2 * spec.typical, u = Math.max(Math.pow(10, -d.digits), Math.round(g.double() * F * Math.pow(10, d.digits)) / Math.pow(10, d.digits)); if (u < r[ti]) { r[ti] = u; r[ei] = 0; r[st] = 'lost'; } return; }
        r[st] = 'lost';
        // job J: every column of the reading that is lost, repeats included (code review, round 7)
        const of = base => cols.map((n, i) => (n === base || (n.startsWith(base + ' r') && /^ r\d+$/.test(n.slice(base.length))) ? i : -1)).filter(i => i >= 0);
        const lastT = d.times && d.times.length ? d.times[d.times.length - 1].col : null;
        const gone = si < 0 ? spec.sides.flatMap(of)   // every condition (three or more in turn too)                 // each one has both: the pair is lost
          : lastT ? of(lastT)                                                               // readings over time: the last one is lost
          : of('end').length ? of('end') : of('value');                                    // the start is kept, the end is lost
        gone.forEach(i => { r[i] = ''; });
      });
    });
    return Object.assign({}, d, { columns: cols, rows });
  }
  // The analysed rows: complete case (policy 5.1). A time until something happens (or a death seen at checks) keeps every row: a loss is censored.
  function complete(d) {
    const st = d.columns.indexOf(STATUS);
    if (st < 0 || d.columns.includes('time') || d.columns.includes('last seen alive')) return d;
    return Object.assign({}, d, { rows: d.rows.filter(r => r[st] !== 'lost') });
  }
  // The rows measured by the look: the first half of the planned units on each side (subjects, holders, or pairs).
  function firstPart(d, sides, ch) {
    const si = d.columns.indexOf('side');
    if (si < 0) return Object.assign({}, d, { rows: d.rows.slice(0, lookUnits(d.rows.length)) });
    const hi = ch && ch.summary ? d.columns.indexOf(ch.unitCol || 'holder') : -1, keep = new Set();
    sides.forEach(s => {
      const rs = d.rows.filter(r => r[si] === s);
      if (hi >= 0) { const hs = [...new Set(rs.map(r => r[hi]))].slice(0, lookUnits(new Set(rs.map(r => r[hi])).size)); rs.filter(r => hs.includes(r[hi])).forEach(r => keep.add(r)); }
      else rs.slice(0, lookUnits(rs.length)).forEach(r => keep.add(r));
    });
    return Object.assign({}, d, { rows: d.rows.filter(r => keep.has(r)) });
  }
  // One made-up study through the rule, for power.js: found (by the rule), stopped at the look, found by 0.05 at each look.
  // keep(a, d): job M's direction rule (power.js), whether a result that is below the threshold goes the way of the
  // question; a result the other way is not a finding. Applied at the look and at the end.
  function outcome(d0, spec, sides, ch, f2, pOf, keep) {
    const A = G.TrialAnalyse, d = prepare(d0, spec), rule = spec.conduct && spec.conduct.look, ok = keep || (() => true);
    const dEnd = complete(d), aEnd = A.run(dEnd, sides, ch, f2), pEnd = pOf(aEnd), endOk = pEnd >= 0 && ok(aEnd, dEnd);
    if (!rule) return { p: pEnd >= 0 && pEnd < 0.05 && !endOk ? 1 : pEnd };
    const dLook = complete(firstPart(d, sides, ch)), aLook = A.run(dLook, sides, ch, f2), pLook = pOf(aLook), lookOk = pLook >= 0 && ok(aLook, dLook);
    if (!(pEnd >= 0) && !(pLook >= 0)) return { p: NaN };
    const stopped = pLook < rule.p[0] && lookOk, found = stopped || (pEnd < rule.p[1] && endOk);
    return { p: found ? 0 : 1, stopped, naive: (pLook < 0.05 && lookOk) || (pEnd < 0.05 && endOk) };
  }

  /* ---- the adjusted estimate after a look (Jennison and Turnbull 2000, chapter 8; stagewise ordering) ----
     theta is the drift on the scale of the final z (E Z_k = theta sqrt(t_k)). When the study goes on to the end,
     g(theta) = P(Z1 >= c1) + P(|Z1| < c1, Z2 >= z2) is solved for 0.5 (median-unbiased) and 0.025 and 0.975 (the
     95% interval). When it stops at the look, the stagewise ordering gives the plain estimate and interval. */
  function gStage(theta, t, c1, z2) {
    const rt = Math.sqrt(t), s1 = Math.sqrt(1 - t), M = 400, h = 2 * c1 / M;
    let acc = 0;
    for (let i = 0; i <= M; i++) {
      const z1 = -c1 + i * h, w = i === 0 || i === M ? 1 : i % 2 ? 4 : 2;
      acc += w * phi(z1 - theta * rt) * (1 - Phi((z2 - rt * z1 - theta * (1 - t)) / s1));
    }
    return 1 - Phi(c1 - theta * rt) + acc * h / 3;
  }
  function solveTheta(q, t, c1, z2) {
    let lo = z2 - 12, hi = z2 + 12;
    for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (gStage(mid, t, c1, z2) < q) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /* ---- the result's numbers for these answers, on the made-up dataset ----
     ctx: { d (the dataset with its losses), sides, ch, f2, rule, loss, linked, smallest, sd, spec }. Returns
     { primary (analyse.js's result on the analysed rows), lines: [[label, value]], notes: [text] }. */
  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  function estOf(a) {
    if (!a || !a.ok) return null;
    const e = a.lines.find(([l, v]) => typeof v === 'number' && /^(adjusted )?(mean )?difference(?! between)/.test(l)), ci = a.lines.find(([l]) => l === '95% interval'), p = a.lines.find(([l]) => l === 'p');
    return e && ci && p ? { est: e[1], ci: ci[1], p: p[1] } : null;
  }
  // The result classes of policy 4.2 (C0 when no smallest difference is stated).
  function classOf(lo, hi, D) {
    const ex = lo > 0 || hi < 0;
    if (!(D > 0)) return ex ? 'C0 difference' : 'C0 inconclusive';
    if (ex) { const a = Math.min(Math.abs(lo), Math.abs(hi)), b = Math.max(Math.abs(lo), Math.abs(hi)); return a >= D ? 'C1' : b < D ? 'C3' : 'C2'; }
    return lo > -D && hi < D ? 'C5' : 'C4';
  }
  const CLASS = { C1: 'difference, at least as large as matters', C2: 'difference; its size is uncertain', C3: 'difference, smaller than matters', C4: 'inconclusive', C5: 'inconclusive about a difference; large differences unlikely', 'C0 difference': 'difference', 'C0 inconclusive': 'inconclusive' };
  const className = c => `${c.replace('C0 ', 'C0, ')} (${CLASS[c]})`;
  function analyse(ctx) {
    const A = G.TrialAnalyse, pOf = G.TrialPowerSim ? G.TrialPowerSim.pOf : null, { d, sides, ch, f2, rule } = ctx;
    const out = { lines: [], notes: [] }, L = (l, v) => out.lines.push([l, v]);
    const dc = complete(d);
    // the result shown comes from the statistics engine where results.js maps the design (19 November 2026)
    out.primary = G.TrialResults ? G.TrialResults.shown(dc, sides, ch, f2) : A.run(dc, sides, ch, f2);
    const st = d.columns.indexOf(STATUS), si = d.columns.indexOf('side'), isTime = d.columns.includes('time');
    const by = a => Object.fromEntries(sides.map((s, i) => [s, a[i]]));
    // counts: obtained (planned), lost, analysed, by side (policy 5.1.6 and 4.3)
    if (st >= 0) {
      const grp = si < 0 ? [d.rows] : sides.map(s => d.rows.filter(r => r[si] === s)), lostN = grp.map(g => g.filter(r => r[st] === 'lost').length);
      L(si < 0 ? 'pairs planned, lost, analysed' : `${isTime ? 'n' : 'subjects'} planned by side`, si < 0 ? [d.rows.length, lostN[0], d.rows.length - lostN[0]] : by(grp.map(g => g.length)));
      if (si >= 0) { L(isTime ? 'lost by side (followed to the time shown, then censored)' : 'lost by side (left out: complete case)', by(lostN)); if (!isTime) L('analysed by side', by(grp.map((g, i) => g.length - lostN[i]))); }
      if (ch && ch.summary && si >= 0) { const hi = d.columns.indexOf(ch.unitCol || 'holder'); L('holders with at least one measured, by side', by(sides.map(s => new Set(dc.rows.filter(r => r[si] === s).map(r => r[hi])).size))); }
    }
    // the early look
    if (rule && rule.kind === 'sequential' && pOf) {
      const part = complete(firstPart(d, sides, ch)), aLook = A.run(part, sides, ch, f2), pLook = pOf(aLook), pEnd = pOf(out.primary);
      L('look: units measured by then on each side (planned)', si < 0 ? [rule.look[0]] : by(rule.look));
      L('look: share of the planned units (information fraction t)', rule.t);
      L('thresholds, two-sided p (look, end), from z', [rule.p[0], rule.p[1], rule.z[0], rule.z[1]]);
      L('look: p', pLook);
      const stop = pLook < rule.p[0];
      L('look: below its threshold', stop ? 'yes: the study would have stopped here' : 'no: the study goes on');
      L(stop ? 'end: p (shown for checking only; the study would have stopped at the look)' : 'end: p, against the end threshold', pEnd);
      if (!stop) L('end: below its threshold', pEnd < rule.p[1] ? 'yes' : 'no');
      const e = estOf(out.primary), el = estOf(aLook);
      if (['welch', 'pairedt', 'ancova', 'additive', 'xover', 'logwelch', 'logxover'].includes(ch.id) && e && el && pEnd > 0 && pEnd < 1 && pLook > 0) {
        if (stop) { L('estimate at the stop: the plain estimate and its 95% interval at the look (median-unbiased under the stagewise ordering when stopping at the first look)', [el.est, el.ci[0], el.ci[1]]); out.notes.push('A study stopped early tends to overstate the difference (Bassler and others 2010, JAMA 303:1180); the plain estimate at the look is shown, labelled.'); }
        else {
          const z2 = Math.sign(e.est) * S.normInv(1 - pEnd / 2), sc = e.est / z2, c1 = rule.z[0];
          const th = [0.5, 0.025, 0.975].map(q => solveTheta(q, rule.t, c1, z2) * sc);
          L('adjusted difference at the end: median-unbiased, with its 95% interval (stagewise ordering, normal approximation: z from the end p with the sign of the difference; theta x difference / z)', th);
        }
      }
    }
    // the sensitivity analysis fixed in advance, when losses could be linked to what is given (policy 5.2, 5.3)
    const lostRows = st >= 0 ? d.rows.filter(r => r[st] === 'lost').length : 0;
    if (ctx.linked && lostRows) sensitivity(ctx, d, dc, out, L);
    return out;
  }
  function sensitivity(ctx, d, dc, out, L) {
    const { sides, ch, f2, spec } = ctx, A = G.TrialAnalyse, st = d.columns.indexOf(STATUS), si = d.columns.indexOf('side');
    const id = ch.id, D = Math.abs(ctx.smallest || 0);
    // the delta-adjusted (tipping point) analysis, in closed form: est(delta) = est - s delta w, with the complete-case
    // standard error; w = sum over sides of (lost share of each planned unit) / (planned units on that side).
    // job J: the log tests are the same tests on the logs, so the same closed form holds on the log scale
    if (['welch', 'pairedt', 'ancova', 'additive', 'xover', 'logwelch', 'logxover'].includes(id) && (sides.length === 2)) {
      const e = estOf(out.primary); if (!e) return;
      let w = 0;
      // job J, the crossover: the estimate is the mean of the two orders' mean differences, so w = (lost share in one
      // order + lost share in the other) / 2, exact for unequal orders too
      if (id === 'xover' || id === 'logxover') { const fi = d.columns.indexOf('first'); w = sides.reduce((a, s) => { const rs = d.rows.filter(r => r[fi] === s); return a + (rs.length ? rs.filter(r => r[st] === 'lost').length / rs.length : 0); }, 0) / 2; }
      else if (si < 0) w = d.rows.filter(r => r[st] === 'lost').length / d.rows.length;
      else sides.forEach(s => {
        const rs = d.rows.filter(r => r[si] === s);
        if (ch.summary) { const hi = d.columns.indexOf(ch.unitCol || 'holder'), hs = [...new Set(rs.map(r => r[hi]))]; w += hs.reduce((a, h) => { const x = rs.filter(r => r[hi] === h); return a + x.filter(r => r[st] === 'lost').length / x.length; }, 0) / hs.length; }
        else w += rs.filter(r => r[st] === 'lost').length / rs.length;
      });
      // against the observed difference (both sides' missing shifted so that it shrinks); when the primary result is
      // inconclusive, also towards it (how far the missing would have to go for a difference to appear)
      const s0 = e.est >= 0 ? 1 : -1, c0 = classOf(e.ci[0], e.ci[1], D), ex = e.ci[0] > 0 || e.ci[1] < 0;
      L(`sensitivity (losses possibly linked to what is given): delta-adjusted analysis${['ancova', 'additive'].includes(id) ? ' (approximate for this model: exact only when what is missing is balanced across its other terms)' : ''}, w = ${id === 'xover' || id === 'logxover' ? 'the mean over the two orders of the lost share in each (delta shifts each lost one\'s difference between the two conditions)' : id === 'pairedt' ? 'the lost share of the pairs (delta shifts each lost pair\'s difference)' : 'sum over sides of lost share / planned on that side'}${ch.log ? '; on the natural-log scale' : ''}`, w);
      L('sensitivity: result class of the primary analysis (policy 4.2)', className(c0));
      (ex ? [1] : [1, -1]).forEach(dir => {
        const sg = s0 * dir, at = dl => classOf(e.ci[0] - sg * dl * w, e.ci[1] - sg * dl * w, D);
        const cands = [0, D, -D].filter((x, i) => i === 0 || D > 0).flatMap(x => e.ci.map(b => sg * (b - x) / w)).filter(x => x > 0).sort((a, b) => a - b);
        const tip = cands.find(x => at(x * (1 + 1e-9) + 1e-12) !== c0), way = dir > 0 ? 'against the difference' : 'with the difference';
        if (tip == null) return;
        L(`sensitivity, the missing shifted by delta ${way} on both sides: delta at which the class changes, in the unit of the result; the same in SDs of the stated spread; the class beyond it`, [tip, ctx.sd > 0 ? tip / ctx.sd : 'not defined', className(at(tip * 1.000001 + 1e-12)) + (Math.sign(e.est - sg * tip * 1.000001 * w) !== s0 ? ', in the other direction' : '')]);
      });
      out.notes.push(`The sensitivity analysis is the tipping point of policy 5.3, in its exact closed form: the missing values on each side are taken as their side's mean (for one value per holder, their holder's mean) shifted by delta against the observed difference, which moves the estimate by delta x w and leaves its standard error as in the complete-case analysis (the limit of delta-adjusted multiple imputation with no other information; Carpenter and Kenward 2013). For the models with further terms the same shift is used, which is exact when what is missing is balanced across those terms. The simulated data lose units at random; they cannot show a mechanism, so this shows the method, not a finding.`);
      return;
    }
    if (id === 'mannwhitney' && !ch.summary) {
      const vi = d.columns.indexOf('value'), ys = sides.map(s => dc.rows.filter(r => r[si] === s).map(r => r[vi])), ls = sides.map(s => d.rows.filter(r => r[si] === s && r[st] === 'lost').length);
      const all = ys.flat(), lo = Math.min(...all) - 1, hi = Math.max(...all) + 1, up = median(ys[1]) >= median(ys[0]);
      const fill = [ys[0].concat(Array(ls[0]).fill(up ? hi : lo)), ys[1].concat(Array(ls[1]).fill(up ? lo : hi))];
      const m = G.TrialAnalyse.mannWhitney(fill[1], fill[0]);
      L(`sensitivity (losses possibly linked): worst-case placement, the lost of ${sides[1]} given ${up ? lo : hi} and of ${sides[0]} ${up ? hi : lo} (beyond every measured value, against the difference); Mann-Whitney p`, m.ok ? m.p : 'not defined');
      L('sensitivity: below 0.05 (primary, worst case)', [G.TrialPowerSim.pOf(out.primary) < 0.05 ? 'yes' : 'no', m.ok && m.p < 0.05 ? 'yes' : 'no']);
      return;
    }
    if (id === 'xoverrank') {
      // job J: the lost of each order given a period difference beyond every measured one, against the difference
      const fi = d.columns.indexOf('first'), a = d.columns.indexOf(sides[1]), b = d.columns.indexOf(sides[0]);
      const pd = (rs, f) => rs.filter(r => r[fi] === f).map(r => (f === sides[1] ? r[a] - r[b] : r[b] - r[a]));
      const pB = pd(dc.rows, sides[1]), pA = pd(dc.rows, sides[0]), lost = f => d.rows.filter(r => r[fi] === f && r[st] === 'lost').length;
      const s = median(pB) >= median(pA) ? 1 : -1, big = Math.max(...pB.concat(pA).map(Math.abs)) + 1;
      const m = G.TrialAnalyse.mannWhitney(pB.concat(Array(lost(sides[1])).fill(-s * big)), pA.concat(Array(lost(sides[0])).fill(s * big)));
      L(`sensitivity (losses possibly linked): worst-case placement, the lost of each order given a period difference of ${-s * big} (${sides[1]} first) or ${s * big} (${sides[0]} first), beyond every measured one and against the difference; Mann-Whitney p on the period differences`, m.ok ? m.p : 'not defined');
      return;
    }
    if (id === 'wilcoxon') {
      const a = d.columns.indexOf(sides[1]), b = d.columns.indexOf(sides[0]), rs = dc.rows, df = rs.map(r => r[a] - r[b]), k = d.rows.length - rs.length;
      const s = median(df) >= 0 ? 1 : -1, big = Math.max(...df.map(Math.abs)) + 1;
      const x = rs.map(r => r[a]).concat(Array(k).fill(-s * big)), y = rs.map(r => r[b]).concat(Array(k).fill(0)), m = S.wilcoxon(x, y);
      L(`sensitivity (losses possibly linked): worst-case placement, each lost pair given a difference of ${-s * big} (larger than any measured, against the difference); Wilcoxon p`, m.ok ? m.p : 'not defined');
      return;
    }
    if (id === 'fisher') {
      const vi = d.columns.indexOf('value'), cnt = (s, v) => dc.rows.filter(r => r[si] === s && r[vi] === v).length, lost = s => d.rows.filter(r => r[si] === s && r[st] === 'lost').length;
      const tab = (yB, yA) => [[cnt(sides[1], 'yes') + yB, cnt(sides[1], 'no') + lost(sides[1]) - yB], [cnt(sides[0], 'yes') + yA, cnt(sides[0], 'no') + lost(sides[0]) - yA]];
      const t1 = tab(0, lost(sides[0])), t2 = tab(lost(sides[1]), 0), m1 = S.fisherExact(t1), m2 = S.fisherExact(t2);
      L(`sensitivity (losses possibly linked): every lost ${sides[1]} a no and every lost ${sides[0]} a yes; table (rows ${sides[1]}, ${sides[0]}; columns yes, no) and Fisher p`, [t1, m1.ok ? m1.p : 'not defined']);
      L(`sensitivity: every lost ${sides[1]} a yes and every lost ${sides[0]} a no; table and Fisher p`, [t2, m2.ok ? m2.p : 'not defined']);
      out.notes.push('Policy 5.2 also names the number of lost ones that would have to go one way to change the class; it is not given in the tester.');
      return;
    }
    if (id === 'kaplanmeier') {
      const ti = d.columns.indexOf('time'), ei = d.columns.indexOf('event');
      const gs = sides.map(s => { const rs = d.rows.filter(r => r[si] === s); return { times: rs.map(r => r[ti]), events: rs.map(r => (r[st] === 'lost' ? 1 : r[ei])) }; });
      const m = S.logRank(gs);
      L('sensitivity (losses possibly linked): every early censoring counted as the event at its time; log-rank p', m.ok ? m.p : 'not defined');
      return;
    }
    out.notes.push('No sensitivity analysis is computed for this test in the tester: the counts by side are all there is (policy 5.2, "otherwise counts only, and the report says so").');
  }

  /* ---- the words (audit items 7, 8 and 9) ----
     Each returns plain lines for file 2: cautions on the result, and how the result may be worded. */
  // The smallest two-sided p a rank test can reach (exact, no ties): Mann-Whitney 2 / C(n1 + n2, n1); Wilcoxon 2 / 2^n.
  function minRankP(id, look) {
    if (id === 'wilcoxon') return Math.min(1, 2 / Math.pow(2, look[0]));
    if (id !== 'mannwhitney' || look.length !== 2) return null;
    let c = 1; const n = look[0] + look[1], k = Math.min(look[0], look[1]);
    for (let i = 1; i <= k; i++) c = c * (n - k + i) / i;
    return Math.min(1, 2 / c);
  }
  const andList = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '');
  function words(f, ctx) {
    const W = f.words || {}, sub = W.subjects || 'subjects', one = W.subject || 'subject',
      /* animal words only for animals: a plain study is not told about animal studies (plan-novice R1) */
      animalSubjects = f.animal === true || /\b(mice|mouse|rats?|animals?|fish|zebrafish|rabbits?|pigs?|monkeys?|dogs?|sheep|cattle|larvae|worms?|flies|chicks?|hamsters?)\b/i.test(sub), out = { look: [], losses: [], formed: [], read: [] };
    const rule = ctx.rule, loss = ctx.loss;
    // item 7
    if (rule) {
      if (rule.kind === 'undecided') out.look.push('Whether the results will be looked at part way through is not decided yet. The 5% level holds only if nobody sees the comparison of the sides before the end; a look that could stop or change the study needs a rule set now, and Tally would give it (one look at half way, the thresholds below).');
      if (rule.kind === 'plain') out.look.push(`A look part way through, to check that all is going well or that the method works only. It changes nothing in the analysis and the 5% level stands, provided the comparison of the sides is not seen: what is looked at stays coded (welfare, counts, method checks, readings pooled over the sides), and the number of ${sub}, the end and the analysis cannot change because of it. If the sides are seen, it is a look that could change the study, and needs the rule. Welfare checks are not looks at the results (concept 6.3).`);
      if (rule.kind === 'unavailable') out.look.push(`A look part way through that could stop or change the study was answered, but Tally plans a stopping rule only for two sides compared by a test on a number, a score or one value per holder (the concept's version 1: two sides; a yes or no, a time until something happens and three or more sides are left out here). So the plan here is a look that changes nothing (safety or method only), with the test at 5% at the end. Looking with the chance to stop, and stopping when p is below 0.05, would raise the false alarms: about 8% with two looks at 0.05 each (Armitage, McPherson and Rowe 1969).`);
      if (rule.kind === 'sequential') {
        out.look.push(`A planned look that may stop the study early. Rule: one look when ${andList(rule.look.map(String))} ${ctx.ch && ctx.ch.summary ? W.holders || 'holders' : sub}${rule.look.length > 1 ? ' on the sides in order' : ''} are measured (a share t = ${Number(rule.t.toPrecision(4))} of the planned number; not asked in the tester, so half way is assumed); the Lan-DeMets O'Brien-Fleming-type spending function, one-sided 0.025 on each side, symmetric (gsDesign sfLDOF, test.type 2; rpact asOF, two-sided 0.05), which gives two-sided thresholds p below ${Number(rule.p[0].toPrecision(3))} at the look (z ${rule.z[0].toFixed(4)}) and p below ${Number(rule.p[1].toPrecision(3))} at the end (z ${rule.z[1].toFixed(4)}), so the false-alarm rate stays at 5% (Lan and DeMets 1983, Biometrika 70:659; O'Brien and Fleming 1979). Efficacy only: no stop for futility is planned. The share counts the planned units, those lost included. If the look comes at another point, the thresholds are recomputed from the same rule at the share actually reached, provided the timing is not chosen from the results.`);
        if (rule.why === 'more' || rule.why === 'both') out.look.push(`"Add more ${sub} if the answer is not yet clear" is not offered: adding after seeing the results raises the false alarms unless a planned adaptive method is used (Bauer and Koehne 1994; Cui, Hung and Wang 1999), which Tally does not have and which gains little over a planned look in small studies (Jennison and Turnbull 2006). Tally's advice: plan now the largest number you could use, with a look that may stop early (the rule above).`);
        if (rule.why === 'nd') out.look.push('What the look could change is not decided, so it is treated as able to stop the study (the cautious choice): the rule above applies.');
        out.look.push(`A study stopped at the look tends to overstate the difference (Bassler and others 2010, JAMA 303:1180), so an adjusted estimate is given (median-unbiased, stagewise ordering; Jennison and Turnbull 2000, chapter 8)${['mannwhitney', 'wilcoxon'].includes(ctx.ch && ctx.ch.id) ? '; for a test on ranks no adjusted estimate exists, and any difference after a stop is labelled as likely to overstate' : ''}.`);
        const mp = minRankP(ctx.ch && ctx.ch.id, rule.look);
        if (mp != null && mp >= rule.p[0]) out.look.push(`With ${andList(rule.look.map(String))} ${ctx.ch.id === 'wilcoxon' ? 'pairs' : 'on the sides'} at the look, the smallest two-sided p a test on ranks can give is ${Number(mp.toPrecision(3))} (${ctx.ch.id === 'wilcoxon' ? '2 / 2^n for n pairs, every difference in the same direction' : '2 / C(n1 + n2, n1), every value on one side beyond every value on the other'}), not below the look's threshold ${Number(rule.p[0].toPrecision(3))}: the look cannot stop the study.`);
      }
    }
    // item 8
    const L = loss;
    if (f.drop && f.drop.known && L) out.losses.push(`${L.asked} ${L.asked === 1 ? one : sub} expected to be lost${L.share ? ` (${Math.round(100 * L.share)}% of all)` : ''}: ${andList(L.per.map((x, i) => `${x} on ${ctx.sides[i]}`))} in the simulated data${ctx.isTime ? ' (up to: one whose event came first is not lost)' : ''}, chosen at random (the simulated data cannot know why ${sub} are lost)${L.capped ? '; fewer than asked, so that every side keeps at least 2' : ''}. Primary analysis: those measured, each in the side it was allocated to (complete case; policy 5.1; White, Horton, Carpenter and Pocock 2011, BMJ 342:d40). The counts planned, lost and analysed are given by side.`);
    if (f.drop && !f.drop.unsure && !L && !ctx.family) out.losses.push(`Some ${sub} are expected to be lost, but no number above none was read from the answer, so the power below assumes none is lost; it will be lower.`);
    if (f.drop && f.drop.unsure) out.losses.push(`How many ${sub} might be lost is not known: the power below assumes none is lost, with a second figure if one on each side is lost.`);
    const linked = linkedOf(f);
    if (f.linked === 'yes' || f.linked === 'ns') out.losses.push(`Losses could be linked to what is given (answer: ${f.linked === 'yes' ? 'yes' : 'not sure'}). Then the ${sub} measured on one side may differ from those lost (the sickest may leave one side), and the comparison can be biased. They are never dropped silently: they are counted by side with the reason, and the result is shown beside a sensitivity analysis fixed now (policy 5.2 and 5.3; ICH E9(R1) 2019). The two are shown side by side; neither is chosen after seeing both.`);
    if (f.excl === 'yes' || f.excl === 'ns') out.losses.push(`A reading may be left out for a reason set now, which could happen more often with what is given (answer: ${f.excl === 'yes' ? 'yes' : 'not sure'}): such readings are counted by side, decided while the sides are coded, and treated as possibly linked losses, with the same sensitivity analysis.`);
    if (f.excl === 'undecided') out.losses.push('Whether any reading will be left out is not decided yet. Any reason must be set before the results are seen and applied while the sides are coded; "looks like an outlier" is not a reason (policy 5.1; Holman and others 2016).');
    if (f.removedData === 'drop') out.losses.push(`The readings of a ${one} taken out at the welfare endpoint are left out. Being taken out can follow from what is given, so these count as possibly linked losses: counted by side, with the sensitivity analysis; for a death or endpoint before the measurement the policy names the worst-rank analysis (Lachin 1999), which needs to know whether higher or lower is worse, not asked in the tester.`);
    if (f.stop === 'remove') out.losses.push('The answers of anyone who stops are removed, so the analysis is not of everyone as allocated (not intention to treat). Stopping can follow from what is given, so these count as possibly linked losses, counted by side, with the sensitivity analysis.');
    if (linked && !L && !ctx.family) out.losses.push('No losses are in the simulated data (no number was given), so the sensitivity analysis named above has nothing to work on here; it is fixed in the plan all the same.');
    // item 9
    const notRandom = f.alloc === 'chosen' || f.alloc === 'set' || f.alloc === 'unknown';
    if (notRandom) {
      const how = { chosen: 'chosen by hand, not drawn at random', set: 'set by something else (such as where they were), not drawn at random', unknown: 'not recorded as drawn at random' }[f.alloc];
      out.formed.push(`The sides were ${how}. The p value assumes that chance alone decided which ${one} got what was given; here it did not, so part or all of any difference may come from how the sides were formed. The test is still run, but the p value is a guide only. Studies that did not randomise found larger effects (Hirst and others 2014, PLoS One 9:e98856, 31 reviews of animal studies).`);
    }
    if (f.alloc === 'random' && (f.conceal === 'yes' || f.conceal === 'ns')) out.formed.push(`The sides were drawn at random, but the person setting up ${f.conceal === 'yes' ? 'could see' : 'may have seen (not recorded)'} the list in advance, so ${sub} could be steered to a side (possible selection bias; Schulz and others 1995, JAMA 273:408: inadequate concealment exaggerated odds ratios by 41%).`);
    const who = { measurer: 'the person measuring', analyst: 'the person analysing', carers: W.people || 'those caring for or giving it', subjects: `the ${sub} themselves` };
    const knewYes = Object.keys(who).filter(k => f.knew[k] === 'yes'), knewNs = Object.keys(who).filter(k => f.knew[k] === 'ns'), knewPart = Object.keys(who).filter(k => f.knew[k] === 'partly');
    if (knewYes.length || knewNs.length || knewPart.length) {
      const what = { measurer: 'readings may lean towards the expected result, most for scores read by eye', analyst: 'exclusions and choices may lean towards the expected result', carers: 'care and handling may differ between the sides', subjects: 'expectations may change what they do or report' };
      const list = knewYes.map(k => `${who[k]} knew which had what (${what[k]})`).concat(knewPart.map(k => `${who[k]} knew which had what for some of them (${what[k]})`)).concat(knewNs.map(k => `whether ${who[k]} knew is not recorded (${what[k]})`));
      out.formed.push(`${list.join('; ').replace(/^./, c => c.toUpperCase())}. Effects measured without blinding come out larger on average: ${animalSubjects ? 'in animal studies non-blinded assessors exaggerated odds ratios by 59% on average (Bello and others 2014, J Clin Epidemiol 67:973, mostly subjective outcomes), and across' : 'across'} 83 matched pairs of evolutionary biology studies the non-blind one had the larger effect in 63% (Holman and others 2015, PLoS Biol 13:e1002190). Read the size of the difference as possibly overstated.`);
    }
    if (['hand', 'free', 'invite', 'avail'].includes(f.chosen)) out.formed.push(`The ${sub} in the study were ${{ hand: 'picked by hand', free: 'whoever was free', invite: 'those who answered an invitation', avail: 'everyone available' }[f.chosen]}: this does not bias the comparison when the sides are then drawn at random, but the result applies to ${sub} like these, and the methods should say how they were picked.`);
    // how the result may be worded (policy 4.1)
    const blindOk = !knewYes.length && !knewNs.length && !knewPart.length;
    if (notRandom) out.read.push('Wording of the result: "higher" or "lower", never "increased", "reduced", "caused" or "the effect of"; the sentence carries the limit: "the sides were not drawn at random, so the difference may come from how they were formed".');
    else if (f.alloc === 'random') out.read.push(`Wording of the result: "increased" or "reduced" may be used, as for a randomised comparison (policy 4.1)${blindOk ? '' : ', with the blinding limit above in the same sentence'}.`);
    else out.read.push('Wording of the result: how the sides were formed was not asked here, so "higher" or "lower" only.');
    if (!blindOk) out.read.push('No confident wording: never "clearly", "strongly" or "proves"; the size is read as possibly overstated.');
    return out;
  }

  const api = { boundaries, obfSpend, spendB, Phi, facts, lostFrom, linkedOf, lookRule, lossPlan, prepare, complete, firstPart, outcome, gStage, solveTheta, analyse, classOf, words, minRankP, SEQ, STATUS };
  G.TrialConduct = api;
})();

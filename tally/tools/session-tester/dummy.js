/* Tally session tester: the made-up dataset (plan step 4, 11 November 2026). A dataset shaped like the trialist's
   study, from the numbers screen, for the outside check only. Random numbers come from Tally's own generator
   (stats.js rng, sfc32-v2), seeded from the participant code, so the same session always gives the same data.
   Values are rounded to the stated digits when made, and every later sum uses the rounded values.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' && window.Stats) || globalThis.Stats;
  // FNV-1a, 32 bits: the participant code (as typed) to a whole-number seed.
  function seedFrom(code) { let h = 0x811c9dc5; for (const ch of String(code || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  const round = (v, d) => { const f = Math.pow(10, d); return Math.round(v * f) / f; };
  const digitsFor = sd => Math.max(0, Math.min(6, 2 - Math.floor(Math.log10(Math.abs(sd) || 1))));
  // Draws, all from one stream g: normal (Box-Muller, Tally's own), gamma (Marsaglia and Tsang 2000), Poisson.
  function gamma(g, shape) {
    if (shape < 1) { const u = g.double(); return gamma(g, shape + 1) * Math.pow(u || 1e-300, 1 / shape); }
    const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { let x, v; do { x = g.normal(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = g.double(); if (u < 1 - 0.0331 * x * x * x * x || Math.log(u || 1e-300) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
  }
  function poisson(g, lam) {
    if (lam <= 0) return 0;
    if (lam > 500) return Math.max(0, Math.round(lam + Math.sqrt(lam) * g.normal()));
    // Knuth's product method, in pieces of 30 so exp() never underflows.
    let k = 0, left = lam;
    while (left > 0) { const step = Math.min(left, 30); left -= step; let p = 1; const L = Math.exp(-step); for (;;) { p *= g.double(); if (p <= L) break; k++; } }
    return k;
  }
  // A count with mean m and SD sd: Poisson when sd^2 <= m, else negative binomial (Poisson with a gamma mean).
  const count = (g, m, sd) => { m = Math.max(0.05, m); const v = sd * sd; if (v <= m * 1.0001) return poisson(g, m); const r = m * m / (v - m); return poisson(g, gamma(g, r) * m / r); };

  /* spec: { kind, sides: [names], effects: [per side], sizes: [subjects per side], holders: [holders per side] or null,
     per (subjects per holder), sexes (true: a sex column), sexesApart, factor2: [two level names] or null, start, cross,
     typical, sd, icc, rho, lowest, highest, followUp, seed, digits,
     holderCol, holderPrefix, idPrefix (audit items 2 and 3: the column that names the holder, e.g. litter, and the
     first letter of holder and row names; a row may be a pool or a whole holder; left out: holder, H, S),
     sexShare (C32: the share of the variation that lies between the sexes; males are the higher), blocks: [{ col,
     share }] (C32: a column of two levels for each, crossed with the sides; level 2 is the higher) }.
     The shares come out of the stated spread first: the total spread stays sd, and icc and rho apply to what is left.
     Without sexShare and blocks the data are exactly what they were before C32.
     sexSd (job 2c, 12 November 2026; Drobniak and others 2024): { female, male }, how many times the stated spread
     each sex has, for a number or a score with a sex column and no crossover; it scales the part of a reading that
     varies from one subject to the next, never the holder's part (with a start value, both readings, so the link
     between them is kept). It
     draws nothing, so without it, or with 1 and 1, the data are exactly what they were.
     Job J (11 November 2026; choices by two independent subagents, pipeline/tally-v1/QUESTIONS.md):
     log (a number on the log scale): a reading is exp(ln typical + effect + sd z), so typical is the geometric mean,
     sd the SD of the log values and each effect a log ratio. reps: { n, fail, tech } (a number only): n readings at
     one go, each failing with chance fail (blank), tech the share of the subject's own part of a reading that is
     technical noise, new for each repeat (with slope, a share of the res part only); columns "<name> r1" to "<name> rn". slope: { times, unit, shares: { int,
     slope, res } } (a number, not a crossover): readings at the times given (from 0), one column each, "<unit> <time>";
     the effects are differences in rate per unit of time; at the last reading the spread splits into the subject's own
     level (int), its own rate (slope) and the rest (res), each with the share between holders taken out first; sex and
     blocks move the level only. period (a crossover, in SDs): added to every second reading. Without any of these
     the data are exactly what they were. Returns { columns, rows, seed, generator, digits, notes }. */
  const unitOne = u => String(u || 'unit of time').replace(/s$/, '');
  /* Unequal numbers of females and males (audit item 16, job L, 12 November 2026; two independent subagents agreed,
     pipeline/tally-v1/QUESTIONS.md). spec.sexCounts: [females, males] as stated; used only when they differ (equal
     numbers keep the alternating layout, so earlier datasets are unchanged). Each side gets the stated share of each
     sex, rounded by largest remainder (ties to the earlier side), as an allocation stratified by sex would place them;
     inside a side the smaller sex is spread evenly (so shared holders get some of each where the numbers allow).
     Sexes housed apart: whole holders are given a sex, in the same proportion, at least one of each sex on a side
     with two or more holders. */
  function largestRemainder(total, weights) {
    const W = weights.reduce((a, b) => a + b, 0); if (!(W > 0)) return weights.map(() => 0);
    const raw = weights.map(w => total * w / W), out = raw.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }
  // which of n places (0 to n-1) take the k of one kind, spread evenly
  const spread = (k, n) => Array.from({ length: n }, (_, j) => Math.floor((j + 1) * k / n) > Math.floor(j * k / n));
  function sexPlan(spec, rowsPerSide) {
    const c = spec.sexCounts; if (!Array.isArray(c) || c.length !== 2) return null;
    const nf = Number(c[0]), nm = Number(c[1]); if (!(nf > 0) || !(nm > 0) || nf === nm) return null;
    const f = nf / (nf + nm);
    if (spec.sexesApart && spec.holders) {
      const hs = spec.holders, Hf = largestRemainder(Math.round(f * hs.reduce((a, b) => a + b, 0)), hs).map((x, i) => (hs[i] >= 2 ? Math.min(hs[i] - 1, Math.max(1, x)) : x));
      return { apart: hs.map((h, i) => { const minor = Math.min(Hf[i], h - Hf[i]), s = spread(minor, h), fem = Hf[i] <= h - Hf[i]; return s.map(x => (x === fem ? 'female' : 'male')); }), females: Hf };
    }
    const R = rowsPerSide.reduce((a, b) => a + b, 0), F = largestRemainder(Math.round(f * R), rowsPerSide);
    return { rows: rowsPerSide.map((r, i) => { const minor = Math.min(F[i], r - F[i]), s = spread(minor, r), fem = F[i] <= r - F[i]; return s.map(x => (x === fem ? 'female' : 'male')); }), females: F };
  }
  function make(spec) {
    const g = S.rng(spec.seed), kind = spec.kind, notes = [];
    const sd = spec.sd > 0 ? spec.sd : 1, icc = spec.holders ? Math.min(0.9, Math.max(0, spec.icc || 0)) : 0, rho = Math.min(0.95, Math.max(0, spec.rho || 0));
    const isLog = kind === 'number' && !!spec.log && spec.typical > 0, lnT = isLog ? Math.log(spec.typical) : 0;
    const digits = spec.digits != null ? spec.digits : kind === 'number' ? digitsFor(isLog ? spec.typical * sd : sd) : kind === 'time' ? Math.max(1, digitsFor(spec.typical / 2)) : 0;
    const reps = kind === 'number' && spec.reps && spec.reps.n > 1 ? { n: Math.min(10, Math.round(spec.reps.n)), fail: Math.min(0.5, Math.max(0, spec.reps.fail || 0)), tech: Math.min(0.9, Math.max(0, spec.reps.tech || 0)) } : null;
    const slope = (kind === 'number' || kind === 'category') && !spec.cross && spec.slope && (spec.slope.times || []).length > 1 ? spec.slope : null;
    const repCols = c => reps ? Array.from({ length: reps.n }, (_, j) => `${c} r${j + 1}`) : [c];
    const put = (r, v) => { if (Array.isArray(v)) v.forEach(x => r.push(x)); else r.push(v); };
    const timeCol = t => `${unitOne(slope.unit)} ${t}`;
    // one number from a value z in SDs: on the log scale never 0 once rounded
    const numOf = (side, z, tt) => { const e = (spec.effects[side] || 0) * (tt == null ? 1 : tt); return isLog ? Math.max(Math.pow(10, -digits), round(Math.exp(lnT + e + sd * z), digits)) : round(spec.typical + e + sd * z, digits); };
    const k3 = spec.cross && spec.sides.length > 2;
    const turnTime = spec.cross && kind === 'time';   // tester wiring 4a: a time given in turn, one row per one and period
    const cols = ['id', spec.cross ? (k3 || turnTime ? 'order' : 'first') : 'side'];
    if (spec.holders) cols.push(spec.holderCol ? String(spec.holderCol) : 'holder'); // holderCol: the places, when they are the unit
    if (spec.sexes) cols.push('sex');
    if (spec.factor2) cols.push(spec.factor2col || 'second');
    const blk = spec.cross ? [] : (spec.blocks || []), sexShare = spec.sexes && !spec.cross ? Math.max(0, spec.sexShare || 0) : 0;
    blk.forEach(b => cols.push(b.col));
    // job L: covariates recorded as a number for each one (age), made up standardised: 0 is the average, 1 one SD
    const cov = spec.cross ? [] : (spec.covariates || []);
    // their own stream, seeded from the dataset (covSeed: the same for every result of makeSeveral), so a covariate
    // leaves the other draws as they are and every result of a subject sees the same value
    const gc = cov.length ? S.rng(((spec.covSeed != null ? spec.covSeed : spec.seed) ^ 0x434f5641) >>> 0) : null;
    cov.forEach(c => cols.push(c.col));
    // job N, gap 9: counts over unequal time or area; the exposure drawn uniformly from 0.5 to 1.5, two decimals
    const expo = !spec.cross && kind === 'count' && !!spec.exposure && !spec.holders;
    // tied to one side (choice.js, describe): a column that follows the side exactly; it draws nothing, so the values are unchanged
    const tiedCols = spec.cross ? [] : (spec.tiedCols || []);
    const chk = kind === 'time' && !spec.cross ? (spec.checks === 'daily' ? 1 : spec.checks === 'days23' ? 3 : 0) : 0;
    tiedCols.forEach(c => cols.push(c));
    const fx = sexShare + blk.reduce((a, b) => a + Math.max(0, b.share || 0), 0) + cov.reduce((a, c) => a + Math.max(0, c.share || 0), 0), keep = Math.sqrt(Math.max(0.05, 1 - fx));
    // the fixed part of one reading, in SDs: half the difference either way for each thing with two levels; with L
    // levels (a strain, job L) equally spaced, with the stated share of the variation between equal-sized levels;
    // a covariate: its share times the standardised value
    const L = b => Math.max(2, Math.round(Number(b.levels) || 2));
    const stepOf = (b, l) => { const s = Math.max(0, b.share || 0), n = L(b); return n === 2 ? (l ? 1 : -1) * Math.sqrt(s) : Math.sqrt(12 * s / (n * n - 1)) * (l - (n - 1) / 2); };
    const shiftOf = (sex, lv, zc) => (sexShare ? (sex === 'male' ? 1 : -1) * Math.sqrt(sexShare) : 0) + blk.reduce((a, b, i) => a + stepOf(b, lv[i]), 0) + cov.reduce((a, c, i) => a + Math.sqrt(Math.max(0, c.share || 0)) * zc[i], 0);
    const rows = [];
    let id = 0, hid = 0;
    // Several results (makeSeveral): every bell-shaped draw of the structure is split into a part shared with the
    // subject's other results and a part of its own, sqrt(r) x shared + sqrt(1 - r) x own. The shared draws are fixed
    // for each part of each subject (spec.sharedParts: holder, lasting, start, end), not taken in turn, so results of
    // different kinds, with or without a start value, stay in step: a result without a start value uses
    // sqrt(rho) x lasting + sqrt(1 - rho) x end as its shared draw (science review, 11 November 2026). Two readings at
    // the same time then correlate at r, and so does any sum of parts the analysis uses. Without sharedParts the draws
    // are exactly as before.
    const P = spec.sharedParts && spec.rShared > 0 ? spec.sharedParts : null, rShared = P ? Math.min(0.95, spec.rShared) : 0;
    const mix = sh => (P && sh != null ? Math.sqrt(rShared) * sh + Math.sqrt(1 - rShared) * g.normal() : g.normal());   // a missing shared part: an unshared draw (code review, round 5)
    const plainShared = at => Math.sqrt(rho) * P.lasting[at] + Math.sqrt(1 - rho) * P.end[at];
    const lo = spec.lowest != null ? Math.round(spec.lowest) : -Infinity, hi = spec.highest != null ? Math.round(spec.highest) : Infinity;
    const score = v => Math.min(hi, Math.max(lo, Math.round(v)));
    const pOf = e => Math.min(0.99, Math.max(0.01, (spec.typical + e) / 100));
    const CAT = [[0.5, 0.3, 0.2], [0.3, 0.4, 0.3], [0.4, 0.35, 0.25]];
    const cat = (u, side) => { const p = CAT[Math.min(side, 2)]; return u < p[0] ? 'type 1' : u < p[0] + p[1] ? 'type 2' : 'type 3'; };
    // One reading: base is the shared part (holder and the subject's own lasting part), on the scale of the kind.
    const sexSd = spec.sexSd && spec.sexes && !spec.cross && (kind === 'number' || kind === 'score') ? spec.sexSd : null;
    // sm (sexSd): scales the subject's own part only; u0, the holder's share inside base, is left as it is
    // add: a further shift in SDs (the period of a crossover, job J); 0 leaves every value as it was
    const reading = (side, base, ownVar, shift, sm = 1, u0 = 0, sh, add = 0) => {
      // a count draws no bell-shaped own part; with several results its share of the shared stream moves its mean
      if (kind === 'count' && P) { base += Math.sqrt(rShared * ownVar) * sh; ownVar *= 1 - rShared; }
      if (reps) {
        // job J: the subject's lasting value, then one technical draw for each repeat; a failed repeat is blank
        const own = ownVar * (1 - reps.tech), zb = sm === 1 ? base + Math.sqrt(own) * mix(sh) : u0 + sm * (base - u0 + Math.sqrt(own) * mix(sh));
        return Array.from({ length: reps.n }, () => { const zt = sm * Math.sqrt(ownVar * reps.tech) * g.normal(), bad = g.double() < reps.fail, z1 = zb + zt; return bad ? '' : numOf(side, (fx ? shift + keep * z1 : z1) + add); });
      }
      const e = spec.effects[side] || 0, z0 = kind === 'count' ? 0 : sm === 1 ? base + Math.sqrt(ownVar) * mix(sh) : u0 + sm * (base - u0 + Math.sqrt(ownVar) * mix(sh)), z = (fx ? (kind === 'yesno' ? keep * z0 - shift : shift + keep * z0) : z0) + add; // a yes lies below the cut-off, so the higher level has more of them
      if (kind === 'count' && fx) return count(g, spec.typical + e + sd * (shift + keep * base + add), sd * keep * Math.sqrt(ownVar));
      if (kind === 'number') return numOf(side, z);
      if (kind === 'score') return score(spec.typical + e + sd * z);
      if (kind === 'yesno') return z < S.normInv(pOf(e)) ? 'yes' : 'no';
      if (kind === 'category') return cat(S.normCdf(z), side);   // tester wiring 4a: a category in turn (the one's own part makes its answers alike)
      // a count: the shared part moves the mean; the rest of the spread is negative binomial around it
      if (kind === 'count') return count(g, spec.typical + e + sd * (base + add), sd * Math.sqrt(ownVar));
      return null;
    };
    if (turnTime) {
      // tester wiring 4a (crossovertime): every one has every condition, one period each, each period timed from its own
      // start (an event that can happen again). Orders: for 2 conditions alternating, for 3 the six of a Williams square,
      // in turn by one (or by holder, when holders are shared: the whole holder follows one order). The time in a period
      // is exponential with the typical time of its condition (spec.effects added, as for different ones on each side),
      // scaled by exp(b) for each one: b is bell-shaped with variance icc (the holder's share, one draw per holder) plus
      // rho x (1 - icc) (each one's own lasting part), a default of this tester; censored at followUp (end of the period).
      // Optional, each drawing nothing when absent: spec.period (log-hazard added for each later period), spec.holderPeriod
      // (variance of a part shared by a holder in one period only, which holder strata cannot absorb) and spec.deaths (the
      // chance of dying during a period, exponential; one that dies is censored there, column died, and has no later period).
      const K = spec.sides.length, W3 = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]];
      const ORD = K === 2 ? [[0, 1], [1, 0]] : K === 3 ? W3 : Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i + j) % K));
      cols.push('period', 'condition', 'time', 'event'); if (spec.deaths > 0) cols.push('died');
      const dRate = spec.deaths > 0 ? -Math.log(1 - Math.min(0.9, spec.deaths)) / (spec.followUp || 2 * spec.typical) : 0, hp = spec.holders && spec.holderPeriod > 0 ? spec.holderPeriod : 0;
      let hpDraw = [];
      const H = spec.holders ? spec.holders.reduce((a, b) => a + b, 0) : 0, n = spec.holders ? H * spec.per : spec.sizes[0];
      const icc2 = spec.holders ? icc : 0, m0 = spec.typical, F = spec.followUp || 2 * m0;
      let u = 0, h = -1;
      for (let i = 0; i < n; i++) {
        if (spec.holders && i % spec.per === 0) { h++; u = Math.sqrt(icc2) * g.normal(); if (hp) hpDraw = spec.sides.map(() => Math.sqrt(hp) * g.normal()); }
        const b = u + Math.sqrt(rho * (1 - icc2)) * g.normal(), ord = ORD[(spec.holders ? h : i) % ORD.length];
        const sid = 'S' + String(++id).padStart(3, '0'), sex = spec.sexes ? (i % 2 === Math.floor(i / 2) % 2 ? 'female' : 'male') : null;
        let dead = false;
        ord.forEach((c, per) => {
          if (dead) return;
          const r = [sid, ord.map(j => spec.sides[j]).join(', ')];
          if (spec.holders) r.push('H' + String(h + 1).padStart(2, '0'));
          if (spec.sexes) r.push(sex);
          const m1 = Math.max(m0 * 0.1, m0 + (spec.effects[c] || 0)), rate = Math.LN2 / m1 * Math.exp(b + (spec.period || 0) * per + (hp ? hpDraw[per] : 0)), t = -Math.log(1 - g.double()) / rate;
          const td = dRate ? -Math.log(1 - g.double()) / dRate : Infinity, end = Math.min(t, F, td);
          r.push(per + 1, spec.sides[c], Math.max(Math.pow(10, -digits), round(end, digits)), t <= F && t <= td ? 1 : 0);
          if (dRate) { dead = td < Math.min(t, F); r.push(dead ? 1 : 0); }
          rows.push(r);
        });
      }
      notes.push(`Each one has every condition, one after the other (${K === 2 ? 'the order alternating' : K === 3 ? 'the six orders of a Williams square in turn' : 'cyclic orders'}${spec.holders ? ', one order for each whole holder' : ''}); one row for each one and period, each period timed from its own start and stopped at ${F}. Each one's own pace: a hidden bell-shaped value with variance ${spec.holders ? `${icc} between holders plus ` : ''}${rho} x the rest (a default), multiplying its rate in every period.${spec.period ? ` A simulated period effect: ${spec.period} added to the log hazard for each later period.` : ' No period effect is simulated.'}${hp ? ` Each holder also has a part of its own in each period (variance ${hp}).` : ''}${dRate ? ` Each one may die during a period (chance ${Math.min(0.9, spec.deaths)}); the time then stops there (died 1, event 0) and it has no later period.` : ''} No carry-over is simulated.`);
    } else if (spec.cross && (k3 || spec.holders)) {
      // job N: three or more conditions in turn (orders from a Williams square: for 3, all six orders, in turn), or
      // two conditions in turn with shared holders (each holder has both, the order alternating between holders; the
      // holder's share of the variation, then the link between two readings of one inside it)
      const W3 = spec.fixedOrder ? [[0, 1, 2]] : [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]];   // B3: before and after, one fixed order   // tester wiring 4a: with holders, one order per holder
      // job J: repeat columns for each condition, and the period (spec.period, in SDs for each later position)
      (k3 ? spec.sides : [spec.sides[1], spec.sides[0]]).forEach(sd => repCols(sd).forEach(x => cols.push(x)));
      const per = spec.period || 0;
      const H = spec.holders ? spec.holders.reduce((a, b) => a + b, 0) : 0, n = spec.holders ? H * spec.per : spec.sizes[0];
      const icc2 = spec.holders ? icc : 0;
      let u = 0, h = -1;
      for (let i = 0; i < n; i++) {
        if (spec.holders && i % spec.per === 0) { h++; u = Math.sqrt(icc2) * g.normal(); }
        const b = u + Math.sqrt(rho * (1 - icc2)) * g.normal(), own = (1 - rho) * (1 - icc2);
        const r = ['S' + String(++id).padStart(3, '0')];
        if (k3) r.push(W3[(spec.holders ? h : i) % W3.length].map(j => spec.sides[j]).join(', ')); else r.push(spec.fixedOrder || (spec.holders ? h : i) % 2 ? spec.sides[0] : spec.sides[1]);
        if (spec.holders) r.push('H' + String(h + 1).padStart(2, '0'));
        if (spec.sexes) r.push(i % 2 === Math.floor(i / 2) % 2 ? 'female' : 'male');
        if (k3) { const ord = W3[(spec.holders ? h : i) % W3.length]; spec.sides.forEach((_, j) => put(r, reading(j, b, own, 0, 1, 0, undefined, per * ord.indexOf(j)))); }
        else { const bFirst = !spec.fixedOrder && !((spec.holders ? h : i) % 2); put(r, reading(1, b, own, 0, 1, 0, undefined, bFirst ? 0 : per)); put(r, reading(0, b, own, 0, 1, 0, undefined, bFirst ? per : 0)); }
        rows.push(r);
      }
      notes.push(k3 ? `Each one has every condition, one after the other, ${spec.fixedOrder ? 'all in the same fixed order (column order)' : 'in one of the six orders of a Williams square (column order)'}; one reading under each. How closely the readings of one follow each other: ${rho} (a default). No period effect and no carry-over are simulated.`
        : `Each holder has both conditions, one after the other, ${spec.fixedOrder ? 'all in the same fixed order' : 'the order alternating between holders'}; every one in it has one reading under each. Share of the variation between holders: ${icc}; how closely the two readings of one follow each other: ${rho} (defaults).`);
    } else if (spec.cross) {
      [spec.sides[1], spec.sides[0]].forEach(c => repCols(c).forEach(x => cols.push(x)));
      const n = spec.sizes[0], per = spec.period || 0;
      for (let i = 0; i < n; i++) {
        const b = Math.sqrt(rho) * mix(P && P.lasting[i]), first = spec.fixedOrder || i % 2 ? spec.sides[0] : spec.sides[1];   // B3: before and after, without it first
        const r = ['S' + String(++id).padStart(3, '0'), first];
        if (spec.sexes) r.push(i % 2 === Math.floor(i / 2) % 2 ? 'female' : 'male');
        // the period (job J): added to the reading taken second
        put(r, reading(1, b, 1 - rho, 0, 1, 0, P && P.end[i], first === spec.sides[1] ? 0 : per)); put(r, reading(0, b, 1 - rho, 0, 1, 0, P && P.start[i], first === spec.sides[0] ? 0 : per));
        rows.push(r);
      }
      notes.push(`Each one has both; one reading under each. How closely the two readings of one follow each other: ${rho} (a default).`);
      if (per) notes.push(`The second reading of each is ${per} SDs higher than the first would be (a simulated period effect).`);
    } else {
      if (expo) cols.push('exposure', 'value');
      else if (kind === 'time') cols.push(...(chk ? ['last seen alive', 'found dead'] : ['time', 'event'])); else if (slope) slope.times.forEach(t => repCols(timeCol(t)).forEach(x => cols.push(x))); else if (spec.start) ['start', 'end'].forEach(c => repCols(c).forEach(x => cols.push(x))); else repCols('value').forEach(x => cols.push(x));
      // readings over time (job J): shares of the spread at the last reading, the share between holders taken first
      const sh = slope ? Object.assign({ int: 0.5, slope: 0.25, res: 0.25 }, slope.shares || {}) : null, T = slope ? slope.times[slope.times.length - 1] - slope.times[0] : 0;
      let sexTurn = 0;
      const plan = spec.sexes ? sexPlan(spec, spec.sides.map((_, i) => (spec.holders ? spec.holders[i] * spec.per : spec.sizes[i]))) : null;
      if (plan) notes.push(`Females by side: ${plan.females.join(', ')}${plan.apart ? ' holders' : ''} (the stated numbers of each sex, in proportion on every side).`);
      spec.sides.forEach((name, side) => {
        let rowHere = 0;
        const groupsHere = spec.holders ? spec.holders[side] : 1, per = spec.holders ? spec.per : spec.sizes[side];
        for (let h = 0; h < groupsHere; h++) {
          const hname = spec.holders ? (spec.holderPrefix || 'H') + String(++hid).padStart(2, '0') : null;
          const u = spec.holders ? Math.sqrt(icc) * mix(P && P.holder[hid - 1]) : 0;
          // with readings over time (job J), a holder also has a rate of its own (the same share between holders)
          const uS = slope && spec.holders ? Math.sqrt(icc * sh.slope) * mix(P && P.holderRate && P.holderRate[hid - 1]) : 0;
          const hsex = spec.sexesApart && spec.holders ? (plan && plan.apart ? plan.apart[side][h] : hid % 2 ? 'female' : 'male') : null;
          for (let j = 0; j < per; j++) {
            const r = [(spec.idPrefix || 'S') + String(++id).padStart(3, '0'), name];
            if (hname) r.push(hname);
            // sexN (job M, D9): [females, males] on each side, females first, for job M's power figure; it draws nothing.
            // Otherwise the stated numbers in proportion on every side (job L, audit item 16), or alternating.
            const sex = spec.sexes ? hsex || (spec.sexN && !spec.holders ? (j < spec.sexN[0] ? 'female' : 'male') : plan && plan.rows ? plan.rows[side][rowHere] : sexTurn++ % 2 ? 'male' : 'female') : null;
            rowHere++;
            if (spec.sexes) r.push(sex);
            // with holders, one level per holder; with a sex column and no holders, runs of equal length, so that the
            // alternating sexes are spread over every level (job L: with two levels and no runs they would coincide)
            const F2 = spec.factor2 ? spec.factor2.length : 0;
            // holders kept one sex apart alternate female, male, so the level moves every second holder; with hid % F2 the
            // sexes and two levels coincided (19 November 2026, Daniel's fly study: sex and strain could not be told apart);
            // counted within the side (h), so each side has every level with both sexes once it has 2 x levels holders;
            // with fewer, every level first (a two-way analysis needs each cell), as before
            if (spec.factor2) r.push(spec.factor2[spec.holders ? (hsex && !(plan && plan.apart) && groupsHere >= 2 * F2 ? Math.floor(h / 2) : hid) % F2 : spec.sexes ? Math.floor(j * F2 / per) : j % F2]);
            // a block has one level per holder when there are holders; each block halves the run of the one before.
            // A block of L levels (a strain, job L): equal runs on every side, as an allocation within each would give
            const at = spec.holders ? h : j, cnt = spec.holders ? groupsHere : per;
            // wiring 4b review: with the second thing in alternate rows (no holders, no sex column), a two-level block
            // moves every F2 rows, or it would coincide with the second thing (a three-question model had an empty cell)
            const f2run = !spec.holders && !spec.sexes && F2 ? F2 : 1;
            const lv = blk.map((b, i) => L(b) > 2 ? Math.floor(at * L(b) / cnt) : Math.floor(at / (f2run * Math.pow(2, i + (spec.holders ? (hsex ? 1 : 0) : (spec.sexes ? 1 : 0))))) % 2);
            blk.forEach((b, i) => r.push(`${b.col} ${lv[i] + 1}`));
            const zc = cov.map(() => round(gc.normal(), 2));
            zc.forEach(z => r.push(z));
            tiedCols.forEach(c => r.push(`${c} ${side + 1}`));
            const shift = fx ? shiftOf(sex, lv, zc) : 0, sm = sexSd ? sexSd[sex] : 1;
            const within = 1 - icc;
            if (kind === 'time') {
              // job N: sex and each block allowed for change the typical time by exp(-shift / 2) (level 2 sooner)
              const m0 = spec.typical, m1 = Math.max(m0 * 0.1, m0 + (spec.effects[side] || 0)) * (fx ? Math.exp(-shift / 2) : 1), rate = Math.LN2 / m1;
              const t = -Math.log(1 - g.double()) / rate, F = spec.followUp || 2 * m0;
              // checks once a day (1) or every 2 to 3 days (3) (engine wiring 2): the last check seen alive and the check found
              // dead (blank: alive at the last check), as icluster takes them; the same draw, so the stream is unchanged
              if (chk) { const last = Math.floor(F / chk) * chk, la = Math.min(last, Math.floor(t / chk) * chk); r.push(la, t <= last && la + chk <= last ? la + chk : ''); }
              else r.push(Math.max(Math.pow(10, -digits), round(Math.min(t, F), digits)), t <= F ? 1 : 0); // never a time of 0
            } else if (kind === 'category' && slope) {
              // tester wiring 4b part 2: a category at each time; every side starts at the first side's shares and moves in a
              // straight line to its own by the last reading; each one's own lasting part (half) links its readings
              const z0 = u + Math.sqrt(within / 2) * g.normal();
              slope.times.forEach(t => {
                const fr = T > 0 ? (t - slope.times[0]) / T : 1, p = CAT[0].map((v, c) => (1 - fr) * v + fr * CAT[Math.min(side, 2)][c]);
                const v = S.normCdf(z0 + Math.sqrt(within / 2) * g.normal());
                r.push(v < p[0] ? 'type 1' : v < p[0] + p[1] ? 'type 2' : 'type 3');
              });
            } else if (kind === 'category') r.push(cat(fx ? S.normCdf(shift + keep * g.normal()) : g.double(), side)); // job N: level 2 leans to the later types
            else if (expo) {
              const ex = round(0.5 + g.double(), 2), m0 = Math.max(0.05, spec.typical + (spec.effects[side] || 0) + (fx ? sd * shift : 0)), a = Math.max(0, (sd * sd - spec.typical) / (spec.typical * spec.typical));
              const mu = m0 * ex; r.push(ex, count(g, mu, Math.sqrt(mu + a * mu * mu)));
            }
            else if (slope) {
              const si = rows.length, Pt = (P && P.times) ? ti => P.times[si * slope.times.length + ti] : () => undefined;
              const own = 1 - icc, b0 = u * Math.sqrt(sh.int + sh.res) + Math.sqrt(own * sh.int) * mix(P && P.lasting[si]), b1 = uS + Math.sqrt(own * sh.slope) * mix(P && P.start[si]);
              slope.times.forEach((t, ti) => {
                const f = T > 0 ? (t - slope.times[0]) / T : 1, tt = t - slope.times[0];
                const at = (zr) => { const z1 = b0 + b1 * f + zr; return numOf(side, fx ? shift + keep * z1 : z1, tt); };
                if (reps) { const zr = Math.sqrt(own * sh.res * (1 - reps.tech)) * mix(Pt(ti)); put(r, Array.from({ length: reps.n }, () => { const zt = Math.sqrt(own * sh.res * reps.tech) * g.normal(), bad = g.double() < reps.fail; return bad ? '' : at(zr + zt); })); }
                else put(r, at(Math.sqrt(own * sh.res) * mix(Pt(ti))));
              });
            } else if (spec.start) {
              const at = rows.length, b = u + Math.sqrt(rho * within) * mix(P && P.lasting[at]), own = (1 - rho) * within;
              // the start comes before anything is given: no effect at the start
              put(r, reading(0, b, own, shift, sm, u, P && P.start[at])); put(r, reading(side, b, own, shift, sm, u, P && P.end[at]));
            } else put(r, reading(side, u, within, shift, sm, u, P && plainShared(rows.length)));
            rows.push(r);
          }
        }
      });
      /* Job M, audit 18 (agreed by two independent subagents): several people measure every one. Two columns, one
         per person, whose mean is exactly value (the value analysed). They come from a generator of their own, so
         every other value is unchanged. Each reading's own error has variance 0.25 x SD^2 (so that one person's
         intraclass correlation, ICC(A,1), is about 0.75), and person 1 reads 0.2 SD higher than person 2: DEFAULTS OF THIS
         TESTER, with no measured source. */
      const vi = cols.indexOf('value');
      if (spec.raters && vi >= 0 && (kind === 'number' || kind === 'score')) {
        const g2 = S.rng((spec.seed ^ 0x52415445) >>> 0), step = kind === 'score' ? 1 : Math.pow(10, -digits);
        cols.push('person 1', 'person 2');
        rows.forEach(r => {
          const v = r[vi]; let d = round((0.1 + Math.sqrt(0.125) * g2.normal()) * sd, kind === 'score' ? 0 : digits);
          if (kind === 'score') while (Math.abs(d) > 0 && (v + Math.abs(d) > hi || v - Math.abs(d) < lo)) d -= Math.sign(d) * step;
          r.push(round(v + d, kind === 'score' ? 0 : digits), round(v - d, kind === 'score' ? 0 : digits));
        });
        notes.push('person 1 and person 2: the readings of the two people who measure every one; value is their mean, and is what is analysed. Their agreement is simulated (a default).');
      }
      if (spec.holders) notes.push(`Share of the variation that lies between ${spec.holderMany || 'holders'}: ${icc} (a default).`);
      if (slope && kind === 'category') notes.push(`Readings at ${slope.times.join(', ')} ${slope.unit || ''}; each side starts at the same shares of type 1, 2 and 3 and moves in a straight line to its own by the last reading; half of each one's spread lasts over its readings (defaults).`);
      else if (slope) notes.push(`Readings at ${slope.times.join(', ')} ${slope.unit || ''}; the effect is a difference in the rate of change${isLog ? ' of the log values' : ''} per ${unitOne(slope.unit)}. At the last reading the spread splits into the level of each (${sh.int}), its own rate (${sh.slope}) and the rest (${sh.res}) (defaults).`);
      if (spec.start) notes.push(`How closely the end reading of one follows its start reading: ${rho} (a default), within ${spec.holderMany || 'holders'} when there are ${spec.holderMany || 'holders'}.`);
    }
    return { columns: cols, rows, seed: g.seed, generator: `Tally stats.js rng, ${g.version}`, digits, notes, ...(slope ? { times: slope.times.map(t => ({ col: timeCol(t), t })) } : {}) };
  }
  /* Several results for each subject (11 November 2026, audit items 4). spec.outcomes: [{ col, kind, typical, sd,
     effects, lowest, highest, followUp }], the first being the main result as typed; spec.rOut: the correlation
     between two results of one subject in every part of the variation (a hidden bell-shaped value for each result, linked
     through a stream of shared draws: a Gaussian copula for numbers, scores and yes or no; for counts the shared
     value moves the mean). Times are drawn independently of the other results. Each result is made by make() with
     its own seed (the first with spec.seed), so the structure (sides, holders, sex, blocks) is the same in every
     one. Returns the dataset with the columns of each result renamed to its col ("<col>" for one value, "<col> start"
     and "<col> end", "<col> time" and "<col> event"), and results: [{ col, kind, columns: { value|start|end|time|event: name } }]. */
  const VALUE_COLS = ['value', 'start', 'end', 'time', 'event'];
  function makeSeveral(spec) {
    const outs = spec.outcomes, base0 = make(Object.assign({}, spec, { outcomes: undefined, sharedParts: undefined }));
    const N = base0.rows.length, H = spec.holders ? spec.holders.reduce((a, b) => a + b, 0) : 0, gs = S.rng((spec.seed ^ 0x53484152) >>> 0);
    const draw = n => Array.from({ length: n }, () => gs.normal());
    const sharedParts = { holder: draw(H), lasting: draw(N), start: draw(N), end: draw(N) };
    // job J: with readings over time, a shared part for each holder's rate and for each reading of each subject, so the
    // results are linked in every part of the variation (science review, round 3)
    if (spec.slope && (spec.slope.times || []).length > 1) Object.assign(sharedParts, { holderRate: draw(H), times: draw(N * spec.slope.times.length) });
    const r = Math.min(0.95, Math.max(0, spec.rOut || 0));
    // the columns that hold a result's readings: these, and in a crossover the two columns named after the sides
    const VC0 = VALUE_COLS.concat(spec.cross ? spec.sides : []);
    // job J: repeat columns ("value r1") and reading-time columns belong to their result as well
    const isVC = (c, d) => VC0.includes(c) || VC0.some(v => c.startsWith(v + ' r') && /^ r\d+$/.test(c.slice(v.length))) || (d && (d.times || []).some(t => c === t.col || (c.startsWith(t.col + ' r') && /^ r\d+$/.test(c.slice(t.col.length)))));
    const parts = outs.map((o, j) => make(Object.assign({}, spec, o, { outcomes: undefined, seed: j ? (Math.imul((spec.seed >>> 0) ^ 0x9e3779b9, j + 1) >>> 0) : spec.seed, covSeed: spec.seed, sharedParts: o.kind === 'time' || o.kind === 'category' ? null : sharedParts, rShared: r, digits: o.digits })));
    const base = parts[0].columns.filter(c => !isVC(c, parts[0])), at = parts[0].columns.map((c, i) => [c, i]).filter(([c]) => !isVC(c, parts[0])).map(([, i]) => i);
    const columns = base.slice(), results = [];
    parts.forEach((d, j) => {
      // built as own entries (security C): a side typed as __proto__ keeps its column
      const pairs = d.columns.filter(c => isVC(c, d)).map(c => [c, c === 'value' ? outs[j].col : /^value r\d+$/.test(c) ? `${outs[j].col}${c.slice(5)}` : `${outs[j].col} ${c}`]), map = Object.fromEntries(pairs);
      columns.push(...pairs.map(([, v]) => v));
      results.push(Object.assign({ col: outs[j].col, kind: outs[j].kind, role: outs[j].role || (j ? 'main' : 'main'), columns: map, digits: d.digits }, d.times ? { times: d.times } : {}));
    });
    const out = parts[0].rows.map((row, i) => at.map(k => row[k]).concat(...parts.map(d => d.columns.map((c, k) => [c, k]).filter(([c]) => isVC(c, d)).map(([, k]) => d.rows[i][k]))));
    const notes = parts[0].notes.slice();
    // prompt 1 is blind: the note says only how many results there are; the correlation and the made-up effects are
    // stated in file 2 (engine.js, the dataset notes for file 2)
    notes.push(`Several results for each one: ${outs.length}, each in its own column.`);
    return { columns, rows: out, seed: parts[0].seed, generator: parts[0].generator, digits: parts[0].digits, notes, results };
  }
  // The dataset seen as one result: its columns renamed back to value (or start and end, time and event).
  function view(d, j) {
    const res = d.results[j], back = Object.fromEntries(Object.entries(res.columns).map(([k, v]) => [v, k]));
    const others = new Set(d.results.flatMap((x, i) => (i === j ? [] : Object.values(x.columns))));
    const keep = d.columns.map((c, i) => [c, i]).filter(([c]) => !others.has(c));
    return Object.assign({ columns: keep.map(([c]) => back[c] || c), rows: d.rows.map(r => keep.map(([, i]) => r[i])), seed: d.seed, generator: d.generator, digits: res.digits, notes: [] }, res.times ? { times: res.times } : {});
  }
  // The dataset as a tab-separated table, one header line; the same text goes into both files.
  const table = d => [d.columns.join('\t')].concat(d.rows.map(r => r.map(v => String(v)).join('\t'))).join('\n');
  const api = { make, makeSeveral, view, seedFrom, table, gamma, poisson, count, digitsFor, largestRemainder, sexPlan };
  if (typeof window !== 'undefined') window.TrialDummy = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialDummy = api;
})();

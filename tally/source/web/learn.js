/* Tally Learn (Oscail Office): interactive lessons on how data arise, how they look and how tests work.
   The words come from lessons.json (formal and plain); this file builds each lesson's figure and controls.
   Every number shown is calculated by the main statistics engine (engine/results, window.TallyEngineA) from the dots on screen;
   Stats (stats.js) still gives the random numbers that make the practice dots, Shapiro-Wilk (a check the engine itself runs through
   that function, below 12 values it does not run it at all), the quartiles and the ranks (the engine gives none of these for a list).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const S = root.Stats, C = root.Charts, D = root.TallyData, U = root.UI, { el, md } = U, { tr } = root.TALLY_T;
  const f = C.num, pT = C.pText, r1 = v => D.round(v, 1);

  /* ---------- the main engine, called as engine-adapter.js does: front-door id, groups [{ name, values }] ---------- */
  const eng = () => root.TallyEngineA;
  const G = (...lists) => lists.map((v, i) => ({ name: 'g' + i, values: v }));
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;     /* the lesson's own data preparation (one value per larva), not a statistic shown */
  /* the engine's refusal codes Learn can reach, in plain sentences */
  const REFUSED = { no_spread: () => tr('Every value is the same, so there is nothing to compare.'), fewer_than_2_units: () => tr('Each group needs at least 2 values.') };
  const words = r => (REFUSED[r && r.reason] ? REFUSED[r.reason]() : tr('Tally could not work out a result from these data, so nothing was run.'));
  const pLine = r => (r.ok ? `p ${pEqT(r.p)}` : r.message);
  /* one list: n, mean, SD, SEM, 95% CI of the mean, median and skewness from the engine; quartiles from Stats (the engine has none) and
     everything for a list the engine refuses (fewer than 2 values, no spread) */
  function describe(v) {
    const base = S.describe(v), E = eng();
    if (!E || v.length < 2) return base;
    const o = E.onesample([{ name: 'x', values: v }], { value: 0 });
    if (!o || !o.ok) return base;
    const g = o.groups[0], k = v.length > 2 ? E.skewness([{ name: 'x', values: v }], {}) : null;
    return Object.assign({}, base, { n: g.n, mean: g.mean, sd: g.sd, sem: o.test.se, ci: o.effect.ci, median: g.median, skewness: k && k.ok ? k.skewness.G1 : base.skewness });
  }
  /* second list minus first, as the lessons always said (b, a): engine ids welch, student; groups in the order [a, b] */
  const twoT = (id, b, a) => {
    const r = eng()[id](G(a, b), {});
    return r && r.ok ? { ok: true, t: r.test.value, df: r.test.df, p: r.test.p, se: r.test.se, diff: r.effect.estimate, ci: r.effect.ci } : { ok: false, message: words(r) };
  };
  const welch = (b, a) => twoT('welch', b, a), studentT = (b, a) => twoT('student', b, a);
  /* the test numbers alone ({ p } or { p, se }) for the thousands of runs of a simulation: the engine's lean entry, the same lines as the full call */
  const leanT = (id, b, a) => { const E = eng(), r = E.lean && E.lean[id] ? E.lean[id](a, b) : null; return r ? { ok: true, p: r.p, se: r.se } : { ok: false, p: NaN, se: NaN }; };
  /* a simulation redraws its figure at most every 250 ms (and at the end), not after every slice of work */
  const throttled = fn => { let last = -Infinity; return (k, n) => { const now = performance.now(); if (k >= n || now - last >= 250) { last = now; fn(k, n); } }; };
  function mannWhitney(b, a) {
    const r = eng().mannwhitney(G(a, b), {});
    if (!r || !r.ok) return { ok: false, message: words(r), p: NaN, U1: NaN, ps: NaN };
    const t = r.test, c = (r.checks || [])[0];
    return { ok: true, U1: t.value, p: t.p, ps: r.superiority.estimate, how: t.method === 'exact' ? (t.ties ? tr('exact (every relabelling)') : tr('exact')) : t.method,
      minP: !t.ties && c && typeof c.value === 'number' ? c.value : null };
  }
  function anova(groups) {
    const r = eng().anova(G(...groups), {});
    if (!r || !r.ok) return { ok: false, message: words(r) };
    const t = r.test, ssw = t.mse * t.df[1], ssb = t.value * t.mse * t.df[0];   /* sums of squares from the engine's F and mean square */
    return { ok: true, F: t.value, p: t.p, df1: t.df[0], df2: t.df[1], msw: t.mse, msb: ssb / t.df[0], ssw, ssb, sst: ssb + ssw, N: t.df[0] + t.df[1] + 1 };
  }
  const pearson = (x, y) => { const r = eng().pearson(G(x, y), {}); return r && r.ok ? { ok: true, r: r.effect.estimate } : { ok: false }; };
  const tPdf = (x, df) => eng().probability_calculator({ dist: 't', params: { df }, x }, {}).density;

  const SW_WORDS = {
    get low_power() { return tr('no departure detected, but with fewer than 6 values the test can rarely detect one'); },
    get departure_low_power() { return tr('departure from a bell shape detected, from very few values'); },
    get departure() { return tr('departure from a bell shape detected'); },
    get no_departure() { return tr('no departure detected (this does not show the shape is normal)'); },
    get too_large() { return tr('p not shown above 5,000 values: use the Q-Q plot'); },
  };
  const pEqT = p => { const t = pT(p); return t.startsWith('<') ? t : '= ' + t; };   /* "p < 0.0001", never "p = < 0.0001" (audit L1) */
  const swText = r => (!r.ok ? r.message : r.pSuppressed ? `W = ${f(r.W, 4)}; ${SW_WORDS[r.state]}` : `W = ${f(r.W, 3)}, p ${pT(r.p).startsWith('<') ? '' : '= '}${pT(r.p)}: ${SW_WORDS[r.state]}`);

  /* A titled figure whose SVG can be replaced without losing its listeners. */
  function panel(title, cls = '') {
    const holder = el('div', { class: 'svg' });
    const fig = el('figure', { class: 'chart ' + cls }, title ? el('figcaption', { text: title }) : null, holder);
    return { fig, holder, set(ch) { holder.replaceChildren(U.safeSvg(ch.svg)); holder._chart = ch; } };
  }
  const row = (...kids) => el('div', { class: 'figrow' }, ...kids);
  const readout = (node, rows) => node.replaceChildren(U.kv(rows));
  const two = (A, B, names = [tr('Control'), tr('Compound X')]) => [{ name: names[0], values: A }, { name: names[1], values: B }];

  /* Rates with 95% Wilson intervals against the 5% line: [{ label, hits, runs, color }] */
  function rateBars(items, th, w = 460, h = 64 + 34 * items.length) {
    const l = 230, rgt = 60, x = C.linear(0, 1, l, w - rgt);
    const maxRate = Math.max(0.1, ...items.map(it => it.runs ? it.hits / it.runs : 0));
    const top = Math.min(1, Math.ceil(maxRate * 10 + 0.5) / 10), xs = C.linear(0, top, l, w - rgt);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${C.esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    for (let t = 0; t <= top + 1e-9; t += top > 0.5 ? 0.2 : 0.1) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="18" y2="${h - 22}" stroke="${th.grid}"/><text x="${xs(t)}" y="${h - 6}" text-anchor="middle" fill="${th.muted}">${Math.round(t * 100)}%</text>`;
    items.forEach((it, i) => {
      const y = 24 + i * 34, rate = it.runs ? it.hits / it.runs : 0;
      const z = 1.96, n = it.runs || 1, c = (rate + z * z / (2 * n)) / (1 + z * z / n), hw = z * Math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n)) / (1 + z * z / n);
      s += `<text x="${l - 10}" y="${y + 15}" text-anchor="end" fill="${th.ink}">${C.esc(it.label)}</text>`;
      if (it.runs) {
        s += `<rect x="${l}" y="${y + 4}" width="${Math.max(1, xs(rate) - l)}" height="16" rx="3" fill="${C.esc(it.color)}" data-tip="${C.esc(tr('{hits} of {runs} ({rate}%); 95% interval {lo}% to {hi}%', { hits: it.hits, runs: it.runs, rate: f(100 * rate, 1), lo: f(100 * Math.max(0, c - hw), 1), hi: f(100 * Math.min(1, c + hw), 1) }))}"/>`;
        s += `<line x1="${xs(Math.max(0, c - hw))}" x2="${xs(Math.min(top, c + hw))}" y1="${y + 12}" y2="${y + 12}" stroke="${th.ink}" stroke-width="1.5"/>`;
        s += `<text x="${Math.min(w - 40, Math.max(xs(rate), xs(Math.min(top, c + hw))) + 8)}" y="${y + 16}" fill="${th.ink}" font-weight="600">${f(100 * rate, 1)}%</text>`;
      } else s += `<text x="${l + 6}" y="${y + 16}" fill="${th.muted}">${C.esc(tr('not run yet'))}</text>`;
    });
    s += `<line x1="${xs(0.05)}" x2="${xs(0.05)}" y1="12" y2="${h - 22}" stroke="${th.ink}" stroke-width="2"/><text x="${xs(0.05) + 4}" y="12" fill="${th.ink}" font-size="11">5%</text>`;
    return { svg: s + '</svg>' };
  }

  const LESSONS = {};

  /* ---------- 1. Where data come from ---------- */
  LESSONS.generate = ctx => {
    const st = { pushes: 1, mode: 'add', n: 400, log: false, values: [], paths: [] };
    let anim = 0, rng = S.rng(101);
    const larva = () => {
      const K = st.pushes, path = [100];
      if (st.mode === 'add') { const a = 10 * Math.sqrt(3 / K); let v = 100; for (let k = 0; k < K; k++) { v += a * (2 * rng() - 1); path.push(v); } return { v, path }; }
      const c = 0.5 * Math.sqrt(3 / K); let lv = 0; for (let k = 0; k < K; k++) { lv += c * (2 * rng() - 1); path.push(100 * Math.exp(lv)); } return { v: 100 * Math.exp(lv), path };
    };
    const show = v => (st.log ? Math.log10(v) : v);
    const domain = () => (st.mode === 'add' ? (st.log ? [Math.log10(55), Math.log10(145)] : [55, 145]) : (st.log ? [1.1, 2.9] : [0, 450]));
    const hist = panel(tr('All the larvae')), path = panel(tr('Six larvae, push by push'));
    const out = el('div', { class: 'readout' });
    ctx.fig.append(row(hist.fig, path.fig), out);
    function draw() {
      const th = ctx.th(), vals = st.values.map(show), dom = domain();
      hist.set(C.histogram(vals.length ? vals : [dom[0]], th, 460, 280, { domain: dom, bins: 30, xTitle: st.log ? tr('log10 of weight (mg)') : tr('Weight (mg)'), curve: vals.length > 30 && !(st.mode === 'multiply' && !st.log) }));
      if (!vals.length) hist.set(C.histogram([], th, 460, 280, { domain: dom, bins: 30, xTitle: st.log ? tr('log10 of weight (mg)') : tr('Weight (mg)'), yMax: 10 }));
      const lines = st.paths.slice(0, 6).map((p, i) => ({ pts: p.map((v, k) => [k, show(v)]), color: th.series[i % 6] }));
      path.set(C.curves(lines.length ? lines : [{ pts: [[0, show(100)], [st.pushes, show(100)]], color: th.grid }], th, 300, 280, { xDomain: [0, Math.max(1, st.pushes)], yDomain: dom, xTitle: tr('Push number'), yTitle: st.log ? tr('log10 weight') : tr('Weight (mg)') }));
      const d = describe(vals), sw = vals.length >= 3 ? S.shapiroWilk(vals) : null;
      readout(out, [[tr('Larvae'), String(d.n)], [tr('Mean'), f(d.mean)], [tr('SD'), f(d.sd)], [tr('Median'), f(d.median)],
        [tr('Skewness'), d.skewness === null ? '–' : f(d.skewness, 2), tr('About 0 for a symmetric shape; positive for a tail to the right')], [tr('Shapiro-Wilk'), sw ? swText(sw) : '–']]);
    }
    function drop(all) {
      cancelAnimationFrame(anim);
      rng = S.rng(101 + Math.floor(Math.random() * 1e6));
      st.values = []; st.paths = [];
      const per = all ? st.n : Math.max(1, Math.round(st.n / 45));
      const stepF = () => {
        for (let i = 0; i < per && st.values.length < st.n; i++) { const l = larva(); st.values.push(l.v); if (st.paths.length < 6) st.paths.push(l.path); }
        draw();
        if (st.values.length < st.n) anim = requestAnimationFrame(stepF);
      };
      stepF();
    }
    ctx.ctl.append(
      U.slider({ label: tr('Pushes per larva'), min: 1, max: 30, value: st.pushes, onInput: v => { st.pushes = v; drop(true); } }),
      U.segmented({ label: tr('The pushes'), options: [['add', tr('Add')], ['multiply', tr('Multiply')]], value: st.mode, onChange: v => { st.mode = v; drop(true); } }),
      U.slider({ label: tr('Larvae'), min: 50, max: 2000, step: 50, value: st.n, fmt: v => v.toLocaleString('en-GB'), onInput: v => { st.n = v; } }),
      U.check({ label: tr('Log scale'), checked: st.log, onChange: v => { st.log = v; draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('Drop the larvae'), () => drop(false), 'primary'), U.button(tr('All at once'), () => drop(true))));
    drop(true);
    return { draw, stop: () => cancelAnimationFrame(anim) };
  };

  /* ---------- 2. One dataset, many pictures ---------- */
  LESSONS.pictures = ctx => {
    const st = { shape: 'normal', n: 30, err: 'mean-sd', seed: 7, values: [], ids: null, frozen: null };
    const regen = () => {
      if (st.shape === 'silk') { const s = D.silk(null, null, 12); st.values = s.values.slice(); st.ids = s.ids; }
      else { st.values = D.sample(st.shape, st.n, S.rng(st.seed), 100, 15).map(r1); st.ids = null; }
    };
    const P = {
      dot: panel(tr('Dot plot (drag a dot)')), bar: panel(tr('Bar chart: mean and error bar only')), box: panel(tr('Box plot')), vio: panel(tr('Violin plot')),
      hist: panel(tr('Histogram')), cum: panel(tr('Cumulative distribution')), qq: panel(tr('Normal Q-Q plot')), xy: panel(tr('XY: value against order measured')),
    };
    const out = el('div', { class: 'readout' });
    ctx.fig.append(el('div', { class: 'grid4' }, ...Object.values(P).map(p => p.fig)), out);
    const W = 300, H = 230, yT = tr('Weight (mg)');
    function draw() {
      const th = ctx.th(), v = st.values, g = [{ name: st.shape === 'silk' ? tr('Day 12') : tr('Larvae'), values: v, ids: st.ids }], m = { l: 50, r: 10, t: 14, b: 36 };
      P.dot.set(C.dotPlot(g, th, W, H, { summary: st.err, yTitle: yT, drag: true, domain: st.frozen || undefined, margin: m, unit: 'mg', caption: false }));
      P.bar.set(C.barOnly(g, th, W, H, { summary: st.err, yTitle: yT, margin: m }));
      P.box.set(C.boxPlot(g, th, W, H, { yTitle: yT, margin: m }));
      P.vio.set(C.violin(g, th, W, H, { yTitle: yT, margin: m }));
      P.hist.set(C.histogram(v, th, W, H, { xTitle: yT, curve: true, margin: m }));
      P.cum.set(C.ecdf(g, th, W, H, { xTitle: yT, margin: m, yTitle: tr('Fraction') }));
      P.qq.set(C.qq(v, th, W, H, { yTitle: yT, margin: m }));
      P.xy.set(C.scatter(v.map((y, i) => ({ x: i + 1, y, tip: tr('Larva {id}: {v} mg', { id: st.ids ? st.ids[i] : i + 1, v: f(y) }) })), th, W, H, { xTitle: tr('Order measured'), yTitle: yT, margin: m, r: v.length > 80 ? 3 : 4.5 }));
      const d = describe(v), sw = S.shapiroWilk(v);
      readout(out, [['n', String(d.n)], [tr('Mean ± SD'), tr('{m} ± {sd} mg', { m: f(d.mean), sd: f(d.sd) }), tr('SD: how spread out the larvae are')], [tr('SEM'), tr('{v} mg', { v: f(d.sem) }), tr('SEM = SD / √n: how precisely the mean is known')],
        [tr('95% CI of the mean'), d.ci ? tr('{a} to {b} mg', { a: f(d.ci[0]), b: f(d.ci[1]) }) : '–'], [tr('Median (IQR)'), tr('{m} ({a} to {b}) mg', { m: f(d.median), a: f(d.q1), b: f(d.q3) })],
        [tr('Skewness'), d.skewness === null ? '–' : f(d.skewness, 2)], [tr('Shapiro-Wilk'), swText(sw)]]);
    }
    U.draggable(P.dot.holder, (gi, i, val, dom) => { st.values[i] = r1(val); st.frozen = dom; draw(); }, () => { st.frozen = null; draw(); });
    const nCtl = U.slider({ label: tr('Larvae (n)'), min: 3, max: 300, value: st.n, onInput: v => { st.n = v; regen(); draw(); } });
    ctx.ctl.append(
      U.select({ label: tr('Shape'), options: [...Object.entries(D.SHAPES), ['silk', tr('Example data: all 24 larvae, Day 12')]], value: st.shape, onChange: v => { st.shape = v; nCtl.input.disabled = v === 'silk'; regen(); draw(); } }),
      nCtl,
      U.segmented({ label: tr('Error bars'), options: [['mean-sd', tr('SD')], ['mean-sem', tr('SEM')], ['mean-ci', tr('95% CI')]], value: st.err, onChange: v => { st.err = v; draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('New sample'), () => { st.seed++; regen(); draw(); })));
    regen();
    return { draw };
  };

  /* ---------- 3. Two measurements in 3D ---------- */
  LESSONS.threed = ctx => {
    const st = { rho: 0.6, n: 800, shape: 'normal', seed: 3, pts: [] };
    const regen = () => {
      const g = S.rng(st.seed), out = [];
      for (let i = 0; i < st.n; i++) {
        const z1 = g.normal(), z2 = g.normal(), yz = st.rho * z1 + Math.sqrt(1 - st.rho * st.rho) * z2;
        const x = st.shape === 'skewed' ? 22 + 8 * Math.exp(0.45 * z1) : 30 + 4 * z1;
        const y = st.shape === 'skewed' ? 100 * Math.exp(0.45 * yz - 0.1) : 100 + 15 * yz;
        out.push({ x: r1(x), y: r1(y) });
      }
      st.pts = out;
    };
    const sc = panel(tr('XY scatter: length and weight of each larva')), hx = panel(tr('Length')), hy = panel(tr('Weight'));
    const canvas = el('canvas', { class: 'c3d', role: 'img', 'aria-label': tr('3D histogram of length and weight. Drag or use the arrow keys to turn it.') });
    const out = el('div', { class: 'readout' });
    const b3 = new C.Bars3D(canvas);
    const views = el('div', { class: 'btns' },
      U.button(tr('View from above'), () => b3.view(0, Math.PI / 2)), U.button(tr('From the side: length'), () => b3.view(0, 0)),
      U.button(tr('From the side: weight'), () => b3.view(-Math.PI / 2, 0)), U.button(tr('Angled view'), () => b3.view(-0.75, 0.62)));
    ctx.fig.append(el('figure', { class: 'chart c3dwrap' }, el('figcaption', { text: tr('3D histogram: drag to turn, or use the arrow keys') }), canvas, views),
      row(sc.fig, el('div', { class: 'col' }, hx.fig, hy.fig)), out);
    function draw() {
      const th = ctx.th(), xs = st.pts.map(p => p.x), ys = st.pts.map(p => p.y);
      const xd = C.domainOf(xs), yd = C.domainOf(ys), m = { l: 50, r: 10, t: 12, b: 36 };
      sc.set(C.scatter(st.pts.map(p => ({ x: p.x, y: p.y, tip: tr('{x} mm, {y} mg', { x: f(p.x), y: f(p.y) }) })), th, 420, 300, { xTitle: tr('Length (mm)'), yTitle: tr('Weight (mg)'), r: 2.6, xDomain: xd, yDomain: yd }));
      hx.set(C.histogram(xs, th, 205, 150, { domain: xd, bins: 12, margin: m, yTitle: tr('Count') }));
      hy.set(C.histogram(ys, th, 205, 150, { domain: yd, bins: 12, margin: m, yTitle: tr('Count'), color: th.series[1] }));
      const span = v => { const lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.001 || 1; return [lo - pad, hi + pad]; };
      b3.set(st.pts, span(xs), span(ys), th, [tr('Length'), tr('Weight')]);   /* the grid spans the data, so the hill fills the floor */
      const r = pearson(xs, ys);
      readout(out, [[tr('Larvae'), String(st.n)], [tr('Correlation (Pearson r)'), r.ok ? f(r.r, 2) : '–', tr('From −1 (downhill line) through 0 to +1 (uphill line)')]]);
    }
    ctx.ctl.append(
      U.slider({ label: tr('Correlation'), min: -0.9, max: 0.9, step: 0.1, value: st.rho, fmt: v => v.toFixed(1), onInput: v => { st.rho = v; regen(); draw(); } }),
      U.slider({ label: tr('Larvae'), min: 100, max: 3000, step: 100, value: st.n, fmt: v => v.toLocaleString('en-GB'), onInput: v => { st.n = v; regen(); draw(); } }),
      U.segmented({ label: tr('Shape'), options: [['normal', tr('Bell-shaped')], ['skewed', tr('Skewed')]], value: st.shape, onChange: v => { st.shape = v; regen(); draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('New sample'), () => { st.seed++; regen(); draw(); })));
    regen();
    root.addEventListener('resize', () => b3.draw());
    return { draw };
  };

  /* Values above, their ranks below: the queue Mann-Whitney uses. */
  function rankStrip(A, B, th, w = 440, h = 190) {
    const all = A.concat(B), { ranks } = S.rank(all), N = all.length, l = 30, rr = w - 20;
    const xv = C.linear(...C.domainOf(all, { pad: 0.03 }), l, rr), xr = C.linear(1, Math.max(2, N), l, rr), yTop = 46, yBot = 140;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${C.esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    s += `<text x="${l}" y="20" fill="${th.muted}">${C.esc(tr('Values (how far apart they are)'))}</text><line x1="${l}" x2="${rr}" y1="${yTop}" y2="${yTop}" stroke="${th.grid}"/>`;
    s += `<text x="${l}" y="${yBot + 34}" fill="${th.muted}">${C.esc(tr('Places in the queue (only the order)'))}</text><line x1="${l}" x2="${rr}" y1="${yBot}" y2="${yBot}" stroke="${th.grid}"/>`;
    const seen = new Map();
    all.forEach((v, i) => {
      const g = i < A.length ? 0 : 1, col = th.series[g], k = seen.get(ranks[i]) || 0; seen.set(ranks[i], k + 1);
      const tip = tr('{g}: {v}, place {p} of {N}', { g: g ? tr('Compound X') : tr('Control'), v: f(v), p: f(ranks[i], ranks[i] % 1 ? 1 : 0), N });
      s += `<line x1="${xv(v).toFixed(1)}" y1="${yTop}" x2="${xr(ranks[i]).toFixed(1)}" y2="${yBot}" stroke="${col}" stroke-opacity="0.35"/>`;
      s += `<circle cx="${xv(v).toFixed(1)}" cy="${yTop}" r="5" fill="${col}" stroke="${th.surface}" stroke-width="2" data-tip="${C.esc(tip)}"/>`;
      s += `<circle cx="${xr(ranks[i]).toFixed(1)}" cy="${yBot - k * 11}" r="5" fill="${col}" stroke="${th.surface}" stroke-width="2" data-tip="${C.esc(tip)}"/>`;
    });
    if (N <= 30) for (let r = 1; r <= N; r++) s += `<text x="${xr(r).toFixed(1)}" y="${yBot + 17}" text-anchor="middle" fill="${th.muted}" font-size="10">${r}</text>`;
    return { svg: s + '</svg>' };
  }

  /* ---------- 4. Parametric and nonparametric ---------- */
  LESSONS.param = ctx => {
    const st = { src: 'sim', shape: 'normal', n: 8, diff: 1, seed: 21, A: [], B: [], frozen: null };
    const regen = () => {
      if (st.src === 'silk') { st.A = D.silk('Male', 'Control', 12).values.slice(); st.B = D.silk('Male', 'Compound X', 12).values.slice(); return; }
      const g = S.rng(st.seed);
      st.A = D.sample(st.shape, st.n, g, 100, 15).map(r1); st.B = D.sample(st.shape, st.n, g, 100 + 15 * st.diff, 15).map(r1);
    };
    const left = panel(tr('With a recipe (parametric): mean, SD and the bell they imply')), right = panel(tr('With a queue (nonparametric): ranks'));
    const outL = el('div', { class: 'readout' }), outR = el('div', { class: 'readout' });
    ctx.fig.append(row(el('div', { class: 'col' }, left.fig, outL), el('div', { class: 'col' }, right.fig, outR)));
    function draw() {
      const th = ctx.th();
      left.set(C.dotPlot(two(st.A, st.B), th, 440, 300, { summary: 'mean-sd', normalCurves: true, drag: true, yTitle: tr('Weight (mg)'), domain: st.frozen || undefined, caption: false }));
      right.set(rankStrip(st.A, st.B, th));
      const w = welch(st.B, st.A), m = mannWhitney(st.B, st.A), dA = describe(st.A), dB = describe(st.B);
      readout(outL, [[tr('Control'), tr('mean {m}, SD {sd}', { m: f(dA.mean), sd: f(dA.sd) })], [tr('Compound X'), tr('mean {m}, SD {sd}', { m: f(dB.mean), sd: f(dB.sd) })],
        [tr("Welch's t test"), w.ok ? tr('t = {t}, df = {df}, p {p}', { t: f(w.t, 2), df: f(w.df, 1), p: pEqT(w.p) }) : w.message], [tr('Difference in means'), w.ok ? tr('{d} mg (95% CI {a} to {b})', { d: f(w.diff), a: f(w.ci[0]), b: f(w.ci[1]) }) : '–']]);
      readout(outR, [[tr('Mann-Whitney U'), m.ok ? tr('U = {u}, p {p} ({how})', { u: f(m.U1, m.U1 % 1 ? 1 : 0), p: pEqT(m.p), how: m.how || '' }) : m.message],
        [tr('P(Compound X larva heavier)'), m.ok ? `${f(100 * m.ps, 0)}%` : '–', tr('The chance that a randomly chosen Compound X larva outweighs a randomly chosen Control larva (a tie counts as half)')],
        [tr('Smallest possible p'), m.minP ? pT(m.minP) : tr('depends on the ties'), tr('Rank tests count arrangements, so a few larvae allow only a few')]]);
    }
    U.draggable(left.holder, (g, i, v, dom) => { (g ? st.B : st.A)[i] = r1(v); st.frozen = dom; draw(); }, () => { st.frozen = null; draw(); });
    const sims = [];
    const nCtl = U.slider({ label: tr('Larvae per group'), min: 3, max: 30, value: st.n, onInput: v => { st.n = v; regen(); draw(); } });
    const dCtl = U.slider({ label: tr('Real difference (in SDs)'), min: 0, max: 2, step: 0.1, value: st.diff, fmt: v => v.toFixed(1), onInput: v => { st.diff = v; regen(); draw(); } });
    const shCtl = U.select({ label: tr('Shape'), options: [['normal', D.SHAPES.normal], ['skewed', D.SHAPES.skewed], ['heavy', D.SHAPES.heavy]], value: st.shape, onChange: v => { st.shape = v; regen(); draw(); } });
    sims.push(nCtl, dCtl, shCtl);
    ctx.ctl.append(
      U.segmented({ label: tr('Data'), options: [['sim', tr('Simulated')], ['silk', tr('Example: Day 12 males')]], value: st.src, onChange: v => { st.src = v; sims.forEach(c => c.querySelectorAll('input,select').forEach(i => { i.disabled = v === 'silk'; })); regen(); draw(); } }),
      shCtl, nCtl, dCtl, el('div', { class: 'btns' }, U.button(tr('New sample'), () => { st.seed++; regen(); draw(); })));
    regen();
    return { draw };
  };

  /* ---------- 5. Statistics are sums of squares ---------- */
  function ssBar(a, th, w = 520, h = 64) {
    const tot = a.sst || 1, x = C.linear(0, tot, 10, w - 10), bw = x(a.ssb) - 10;
    const lab = (cx, t, anchor = 'middle') => `<text x="${cx}" y="56" text-anchor="${anchor}" fill="${th.ink}" font-size="12">${C.esc(t)}</text>`;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${C.esc(th.font)}"><rect width="${w}" height="${h}" fill="${th.surface}"/>` +
      `<rect x="10" y="10" width="${Math.max(0, bw - 1)}" height="26" rx="4" fill="${th.series[3]}" data-tip="${C.esc(tr('Between groups: {v}', { v: f(a.ssb) }))}"/>` +
      `<rect x="${10 + bw + 1}" y="10" width="${Math.max(0, w - 20 - bw - 1)}" height="26" rx="4" fill="${th.series[2]}" data-tip="${C.esc(tr('Within groups: {v}', { v: f(a.ssw) }))}"/>` +
      lab(10, tr('Between {v}', { v: f(a.ssb, 0) }), 'start') + lab(w - 10, tr('Within {v}', { v: f(a.ssw, 0) }), 'end') + lab(w / 2, tr('= Total {v}', { v: f(a.sst, 0) })) + '</svg>' };
  }
  LESSONS.squares = ctx => {
    const names = [tr('Control'), tr('Compound X'), tr('Compound Y')];
    const st = { diff: 1, spread: 1, n: 5, mode: 'total', seed: 5, G: [], frozen: null };
    const regen = () => { const g = S.rng(st.seed); st.G = [100, 100 + 15 * st.diff, 100 + 7.5 * st.diff].map(m => D.sample('normal', st.n, g, m, 15 * st.spread).map(r1)); };
    const sq = panel(tr("Each square: one larva's distance from the line, squared")), bar = panel(tr('The three totals'));
    const table = el('div', { class: 'readout' });
    ctx.fig.append(sq.fig, bar.fig, table);
    function draw() {
      const th = ctx.th(), groups = st.G.map((v, i) => ({ name: names[i], values: v }));
      sq.set(C.squares(groups, th, 620, 340, { mode: st.mode, drag: true, yTitle: tr('Weight (mg)'), domain: st.frozen || undefined }));
      const a = anova(st.G);
      if (!a.ok) { table.replaceChildren(el('p', { text: a.message })); return; }
      bar.set(ssBar(a, th));
      const t = el('table', { class: 'anova' }, el('thead', {}, el('tr', {}, ...[tr('Source'), tr('Sum of squares'), tr('df'), tr('Mean square'), tr('F'), tr('p')].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, el('tr', {}, el('th', { scope: 'row', text: tr('Between groups (signal)') }), el('td', { text: f(a.ssb, 1) }), el('td', { text: String(a.df1) }), el('td', { text: f(a.msb, 1) }), el('td', { text: f(a.F, 2) }), el('td', { text: pT(a.p) })),
          el('tr', {}, el('th', { scope: 'row', text: tr('Within groups (noise)') }), el('td', { text: f(a.ssw, 1) }), el('td', { text: String(a.df2) }), el('td', { text: f(a.msw, 1) }), el('td'), el('td')),
          el('tr', { class: 'total' }, el('th', { scope: 'row', text: tr('Total') }), el('td', { text: f(a.sst, 1) }), el('td', { text: String(a.N - 1) }), el('td'), el('td'), el('td'))));
      table.replaceChildren(t, el('p', { class: 'note', text: tr('Mean square = sum of squares ÷ df. F = {b} ÷ {w} = {F}.', { b: f(a.msb, 1), w: f(a.msw, 1), F: f(a.F, 2) }) }));
    }
    U.draggable(sq.holder, (g, i, v, dom) => { st.G[g][i] = r1(v); st.frozen = dom; draw(); }, () => { st.frozen = null; draw(); });
    ctx.ctl.append(
      U.segmented({ label: tr('Squares measured'), options: [['total', tr('Total: from the grand mean')], ['within', tr('Within: from each group mean')], ['between', tr('Between: group mean from grand mean')]], value: st.mode, onChange: v => { st.mode = v; draw(); } }),
      U.slider({ label: tr('Difference'), min: 0, max: 2, step: 0.1, value: st.diff, fmt: v => v.toFixed(1), onInput: v => { st.diff = v; regen(); draw(); } }),
      U.slider({ label: tr('Spread'), min: 0.3, max: 2, step: 0.1, value: st.spread, fmt: v => v.toFixed(1), onInput: v => { st.spread = v; regen(); draw(); } }),
      U.slider({ label: tr('Larvae per group'), min: 3, max: 8, value: st.n, onInput: v => { st.n = v; regen(); draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('New sample'), () => { st.seed++; regen(); draw(); })));
    regen();
    return { draw };
  };

  /* ---------- 6. What a p value is ---------- */
  LESSONS.pvalue = ctx => {
    const st = { src: 'sim', diff: 1, n: 8, seed: 31, A: [], B: [], labels: [], shuffles: [], curve: true };
    let g = S.rng(77);
    const regen = () => {
      if (st.src === 'silk') { st.A = D.silk('Male', 'Control', 12).values.slice(); st.B = D.silk('Male', 'Compound X', 12).values.slice(); }
      else { const r = S.rng(st.seed); st.A = D.sample('normal', st.n, r, 100, 15).map(r1); st.B = D.sample('normal', st.n, r, 100 + 15 * st.diff, 15).map(r1); }
      st.labels = st.A.map(() => 0).concat(st.B.map(() => 1)); st.shuffles = [];
    };
    const pooled = () => st.A.concat(st.B);
    const diffOf = lab => { const v = pooled(); let a = 0, b = 0, na = 0, nb = 0; lab.forEach((l, i) => { if (l) { b += v[i]; nb++; } else { a += v[i]; na++; } }); return b / nb - a / na; };
    const shuffle = () => { const lab = st.labels.slice(); for (let i = lab.length - 1; i > 0; i--) { const j = g.int(i + 1); [lab[i], lab[j]] = [lab[j], lab[i]]; } return lab; };
    const top = panel(tr('The larvae, with the labels as they are now')), pile = panel(tr('Differences in means after shuffling'));
    const out = el('div', { class: 'readout' });
    ctx.fig.append(row(top.fig, el('div', { class: 'col' }, pile.fig, out)));
    function draw() {
      const th = ctx.th(), v = pooled(), w0 = welch(st.B, st.A), obs = w0.ok ? w0.diff : avg(st.B) - avg(st.A);
      const groups = [0, 1].map(k => { const idx = st.labels.map((l, i) => (l === k ? i : -1)).filter(i => i >= 0); return { name: k ? tr('labelled Compound X') : tr('labelled Control'), values: idx.map(i => v[i]), colors: idx.map(i => th.series[i < st.A.length ? 0 : 1]) }; });
      top.set(C.dotPlot(groups, th, 360, 300, { summary: 'mean-sd', yTitle: tr('Weight (mg)'), caption: false }));
      const st2 = studentT(st.B, st.A), se = st2.ok ? st2.se : 1, df = st.A.length + st.B.length - 2;
      const M = Math.max(Math.abs(obs) * 1.4, 4 * se), bins = 41, bw = 2 * M / bins, counts = new Array(bins).fill(0);
      for (const d of st.shuffles) counts[Math.max(0, Math.min(bins - 1, Math.floor((d + M) / bw)))]++;
      const ext = d => Math.abs(d) >= Math.abs(obs) - 1e-9;
      const bars = counts.map((c, i) => { const mid = -M + (i + 0.5) * bw; return [mid, c, ext(mid) ? th.series[1] : th.muted, tr('{a} to {b}: {c} shuffles', { a: f(mid - bw / 2), b: f(mid + bw / 2), c })]; });
      const list = [{ pts: bars, bars: true }];
      const B = st.shuffles.length;
      if (st.curve && B) list.push({ pts: Array.from({ length: 121 }, (_, i) => { const d = -M + 2 * M * i / 120; return [d, B * bw * tPdf(d / se, df) / se]; }), color: th.ink, tip: tr("The t test's prediction of the pile, without shuffling") });
      const ymax = Math.max(4, ...counts, B ? B * bw * tPdf(0, df) / se : 0) * 1.15;
      pile.set(C.curves(list, th, 460, 260, { xDomain: [-M, M], yDomain: [0, ymax], xTitle: tr('Compound X mean − Control mean (mg)'), yTitle: tr('Shuffles'),
        marks: [{ x: obs, label: tr('your result'), color: th.series[1] }, { x: -obs, color: th.series[1], left: obs > 0, label: tr('as far the other way') }] }));
      const hits = st.shuffles.filter(ext).length, w = w0;
      readout(out, [[tr('Your result'), tr('{v} mg', { v: f(obs) })], [tr('Shuffles so far'), B.toLocaleString('en-GB')], [tr('At least as far from 0'), B ? tr('{h} ({pc}%)', { h: hits.toLocaleString('en-GB'), pc: f(100 * hits / B, 1) }) : '–'],
        [tr('p by shuffling'), B ? (hits ? f(hits / B, 4) : tr('below {v}', { v: f(1 / B, 4) })) : tr('shuffle to see')], [tr("Student's t test"), st2.ok ? `p ${pEqT(st2.p)}` : '–'], [tr("Welch's t test"), w.ok ? `p ${pEqT(w.p)}` : '–']]);
    }
    const run = k => { for (let i = 0; i < k; i++) { const lab = shuffle(); st.shuffles.push(diffOf(lab)); if (i === k - 1) st.labels = lab; } draw(); };
    const sims = [];
    const dCtl = U.slider({ label: tr('Real difference (in SDs)'), min: 0, max: 2, step: 0.1, value: st.diff, fmt: v => v.toFixed(1), onInput: v => { st.diff = v; regen(); draw(); } });
    const nCtl = U.slider({ label: tr('Larvae per group'), min: 4, max: 20, value: st.n, onInput: v => { st.n = v; regen(); draw(); } });
    sims.push(dCtl, nCtl);
    ctx.ctl.append(
      U.segmented({ label: tr('Data'), options: [['sim', tr('Simulated')], ['silk', tr('Example: Day 12 males')]], value: st.src, onChange: v => { st.src = v; sims.forEach(c => { c.input.disabled = v === 'silk'; }); regen(); draw(); } }),
      dCtl, nCtl, U.check({ label: tr("Show the t test's curve"), checked: st.curve, onChange: v => { st.curve = v; draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('Shuffle once'), () => run(1), 'primary'), U.button(tr('Shuffle 100'), () => run(100)), U.button(tr('Shuffle 1,000'), () => run(1000)),
        U.button(tr('Start again'), () => { st.labels = st.A.map(() => 0).concat(st.B.map(() => 1)); st.shuffles = []; draw(); })));
    regen();
    return { draw };
  };

  /* ---------- 7. Independence and replicates ---------- */
  function replicatePlot(exp, th, w = 520, h = 300) {
    const all = exp.flatMap(gr => gr.flat()), dom = C.domainOf(all), fr = { l: 56, r: 14, t: 14, b: 40 };
    const y = C.linear(dom[0], dom[1], h - fr.b, fr.t), band = (w - fr.l - fr.r) / 2;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${C.esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    for (const t of C.ticks(dom[0], dom[1], 5).values) s += `<line x1="${fr.l}" x2="${w - fr.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="${th.grid}"/><text x="${fr.l - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" fill="${th.muted}">${f(t, 0)}</text>`;
    s += `<text transform="translate(14,${(h - fr.b + fr.t) / 2}) rotate(-90)" text-anchor="middle" fill="${th.ink}">${C.esc(tr('Weight (mg)'))}</text>`;
    [tr('Control'), tr('Compound X')].forEach((nm, gi) => {
      const larvae = exp[gi], step = band * 0.8 / larvae.length, x0 = fr.l + band * gi + band * 0.1 + step / 2, col = th.series[gi];
      larvae.forEach((reps, j) => {
        const x = x0 + j * step;
        s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(Math.min(...reps)).toFixed(1)}" y2="${y(Math.max(...reps)).toFixed(1)}" stroke="${col}" stroke-width="2"/>`;
        reps.forEach(v => { s += `<circle cx="${x.toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="${col}" stroke="${th.surface}" stroke-width="2" data-tip="${C.esc(tr('{nm}, larva {j}: {v} mg (one of {k} weighings)', { nm, j: j + 1, v: f(v), k: reps.length }))}"/>`; });
      });
      s += `<text x="${(fr.l + band * (gi + 0.5)).toFixed(1)}" y="${h - fr.b + 18}" text-anchor="middle" fill="${th.ink}">${C.esc(nm)}</text>`;
    });
    s += `<line x1="${fr.l}" x2="${w - fr.r}" y1="${h - fr.b}" y2="${h - fr.b}" stroke="${th.muted}"/>`;
    return { svg: s + '</svg>' };
  }
  LESSONS.independence = ctx => {
    const st = { larvae: 6, reps: 3, noise: 0.3, seed: 41, exp: null, sim: null, running: null };
    const make = g => [0, 1].map(() => Array.from({ length: st.larvae }, () => { const e = 100 + 15 * g.normal(); return Array.from({ length: st.reps }, () => r1(e + 15 * st.noise * g.normal())); }));
    const both = (exp, t = welch) => {
      const sep = t(exp[1].flat(), exp[0].flat()), one = t(exp[1].map(avg), exp[0].map(avg));
      return { sep, avg: one };
    };
    const ex = panel(tr('One experiment: each line is one larva, each dot one weighing')), rates = panel(tr('Experiments where the diet does nothing: how many come out p < 0.05'));
    const out = el('div', { class: 'readout' }), prog = el('p', { class: 'note', 'aria-live': 'polite' });
    ctx.fig.append(row(ex.fig, el('div', { class: 'col' }, out, rates.fig, prog)));
    function draw() {
      const th = ctx.th();
      ex.set(replicatePlot(st.exp, th));
      const r = both(st.exp), nL = st.larvae, nM = st.larvae * st.reps;
      readout(out, [[tr('Every weighing counted as a larva (n = {n} per group)', { n: nM }), r.sep.ok ? tr('p {p}, SE of the difference {se} mg', { p: pEqT(r.sep.p), se: f(r.sep.se) }) : '–'],
        [tr('One value per larva (n = {n} per group)', { n: nL }), r.avg.ok ? tr('p {p}, SE of the difference {se} mg', { p: pEqT(r.avg.p), se: f(r.avg.se) }) : '–']]);
      const s = st.sim;
      rates.set(rateBars([{ label: tr('Every weighing counted (n = {n})', { n: nM }), hits: s ? s.sep : 0, runs: s ? s.runs : 0, color: th.series[1] },
        { label: tr('One value per larva (n = {n})', { n: nL }), hits: s ? s.avg : 0, runs: s ? s.runs : 0, color: th.series[0] }], th));
    }
    function simulate() {
      if (st.running) st.running();
      const g = S.rng(st.seed * 7 + 1), runs = 1000;
      st.sim = { sep: 0, avg: 0, runs: 0 };
      st.running = U.chunked(runs, () => { const r = both(make(g), (b, a) => leanT('welch', b, a)); st.sim.runs++; if (r.sep.p < 0.05) st.sim.sep++; if (r.avg.p < 0.05) st.sim.avg++; },
        throttled((k, n) => { prog.textContent = k < n ? tr('Running {k} of {n}…', { k: k.toLocaleString('en-GB'), n: n.toLocaleString('en-GB') }) : tr('{n} experiments, none with a real difference.', { n: n.toLocaleString('en-GB') }); draw(); }), () => { st.running = null; });
    }
    const fresh = () => { st.seed++; st.exp = make(S.rng(st.seed)); st.sim = null; prog.textContent = ''; draw(); };
    ctx.ctl.append(
      U.slider({ label: tr('Larvae per group'), min: 3, max: 12, value: st.larvae, onInput: v => { st.larvae = v; fresh(); } }),
      U.slider({ label: tr('Weighings per larva'), min: 2, max: 6, value: st.reps, onInput: v => { st.reps = v; fresh(); } }),
      U.slider({ label: tr('Balance error (compared with larva-to-larva spread)'), min: 0.1, max: 1, step: 0.1, value: st.noise, fmt: v => `${Math.round(v * 100)}%`, onInput: v => { st.noise = v; fresh(); } }),
      el('div', { class: 'btns' }, U.button(tr('Run 1,000 experiments'), simulate, 'primary'), U.button(tr('New experiment'), fresh)));
    st.exp = make(S.rng(st.seed));
    return { draw, stop: () => st.running && st.running() };
  };

  /* ---------- 8. Normality and its tests ---------- */
  LESSONS.normality = ctx => {
    const st = { shape: 'skewed', n: 5, seed: 51, x: [], hist: [], running: null };
    const regen = () => { st.x = D.sample(st.shape, st.n, S.rng(st.seed), 100, 15); };
    const qq = panel(tr('One sample: Q-Q plot')), hi = panel(tr('One sample: histogram')), rates = panel(tr('How often Shapiro-Wilk says "departure detected" (p < 0.05)'));
    const out = el('div', { class: 'readout' }), prog = el('p', { class: 'note', 'aria-live': 'polite' });
    ctx.fig.append(row(qq.fig, hi.fig), out, rates.fig, prog);
    function draw() {
      const th = ctx.th();
      qq.set(C.qq(st.x, th, 320, 250, { yTitle: tr('Value') }));
      hi.set(C.histogram(st.x, th, 320, 250, { xTitle: tr('Value'), curve: st.n >= 10 }));
      readout(out, [[tr('This sample'), tr('{shape}, n = {n}', { shape: D.SHAPES[st.shape], n: st.n })], [tr('Shapiro-Wilk'), swText(S.shapiroWilk(st.x))]]);
      const items = st.hist.slice(-6).map((h, i) => ({ label: tr('{shape}, n = {n}', { shape: D.SHAPES[h.shape].replace(/ \(.*\)/, ''), n: h.n.toLocaleString('en-GB') }), hits: h.hits, runs: h.runs, color: th.series[h.shape === 'normal' ? 0 : 1] }));
      rates.set(rateBars(items.length ? items : [{ label: tr('Run some samples'), hits: 0, runs: 0, color: th.series[0] }], th, 520));
    }
    function simulate() {
      if (st.running) st.running();
      const g = S.rng(st.seed * 13 + st.n), runs = 1000, h = { shape: st.shape, n: st.n, hits: 0, runs: 0 };
      st.hist.push(h);
      st.running = U.chunked(runs, () => { const r = S.shapiroWilk(D.sample(st.shape, st.n, g, 100, 15)); h.runs++; if (r.ok && r.p < 0.05) h.hits++; },
        throttled((k, n) => { prog.textContent = k < n ? tr('Running {k} of {n}…', { k: k.toLocaleString('en-GB'), n: n.toLocaleString('en-GB') }) : tr(st.shape === 'normal' ? '{n} samples of {size}, every one truly bell-shaped.' : '{n} samples of {size}, every one truly not bell-shaped.', { n: n.toLocaleString('en-GB'), size: st.n.toLocaleString('en-GB') }); draw(); }), () => { st.running = null; });
    }
    ctx.ctl.append(
      U.select({ label: tr('True shape'), options: Object.entries(D.SHAPES), value: st.shape, onChange: v => { st.shape = v; regen(); draw(); } }),
      U.segmented({ label: tr('Values per sample (n)'), options: [5, 10, 20, 50, 100, 500, 2000].map(v => [v, v.toLocaleString('en-GB')]), value: st.n, onChange: v => { st.n = +v; regen(); draw(); } }),
      el('div', { class: 'btns' }, U.button(tr('Run 1,000 samples'), simulate, 'primary'), U.button(tr('New sample'), () => { st.seed++; regen(); draw(); }), U.button(tr('Clear results'), () => { st.hist = []; prog.textContent = ''; draw(); })));
    regen();
    return { draw, stop: () => st.running && st.running() };
  };

  /* ---------- 9. Equal spread: Student or Welch ---------- */
  LESSONS.variance = ctx => {
    const st = { ratio: 3, nA: 20, nB: 5, seed: 61, res: null, running: null };
    const ex = panel(tr('One experiment with no real difference')), rates = panel(tr('False alarms (p < 0.05) when the diet does nothing'));
    const prog = el('p', { class: 'note', 'aria-live': 'polite' }), ctl = {};
    ctx.fig.append(row(ex.fig, el('div', { class: 'col' }, rates.fig, prog)));
    const sampleOnce = g => [Array.from({ length: st.nA }, () => 100 + 10 * g.normal()), Array.from({ length: st.nB }, () => 100 + 10 * st.ratio * g.normal())];
    function draw() {
      const th = ctx.th(), [A, B] = sampleOnce(S.rng(st.seed));
      ex.set(C.dotPlot(two(A.map(r1), B.map(r1)), th, 360, 290, { summary: 'mean-sd', yTitle: tr('Weight (mg)') }));
      const r = st.res;
      rates.set(rateBars([{ label: tr("Student's t test"), hits: r ? r.student : 0, runs: r ? r.runs : 0, color: th.series[1] }, { label: tr("Welch's t test"), hits: r ? r.welch : 0, runs: r ? r.runs : 0, color: th.series[0] }], th));
    }
    function simulate() {
      if (st.running) st.running();
      const g = S.rng(st.seed * 17 + 3), runs = 2000;
      st.res = { student: 0, welch: 0, runs: 0 };
      st.running = U.chunked(runs, () => { const [A, B] = sampleOnce(g); st.res.runs++; if (leanT('student', B, A).p < 0.05) st.res.student++; if (leanT('welch', B, A).p < 0.05) st.res.welch++; },
        throttled((k, n) => { prog.textContent = k < n ? tr('Running {k} of {n}…', { k: k.toLocaleString('en-GB'), n: n.toLocaleString('en-GB') }) : tr('{n} experiments: Control n = {a}, Compound X n = {b}, Compound X {r} × as variable.', { n: n.toLocaleString('en-GB'), a: st.nA, b: st.nB, r: st.ratio }); draw(); }), () => { st.running = null; });
    }
    const set = (nA, nB, ratio) => { st.nA = nA; st.nB = nB; st.ratio = ratio; ctl.a.set(nA); ctl.b.set(nB); ctl.r.set(ratio); st.res = null; prog.textContent = ''; draw(); };
    ctl.r = U.slider({ label: tr('Compound X spread (× Control)'), min: 1, max: 4, step: 0.5, value: st.ratio, fmt: v => `${v} ×`, onInput: v => { st.ratio = v; st.res = null; draw(); } });
    ctl.a = U.slider({ label: tr('Control larvae'), min: 3, max: 30, value: st.nA, onInput: v => { st.nA = v; st.res = null; draw(); } });
    ctl.b = U.slider({ label: tr('Compound X larvae'), min: 3, max: 30, value: st.nB, onInput: v => { st.nB = v; st.res = null; draw(); } });
    ctx.ctl.append(ctl.r, ctl.a, ctl.b,
      el('div', { class: 'btns' }, U.button(tr('Run 2,000 experiments'), simulate, 'primary'), U.button(tr('New example'), () => { st.seed++; draw(); })),
      el('div', { class: 'btns presets' }, el('span', { class: 'lbl', text: tr('Try:') }), U.button(tr('Small group more variable'), () => set(20, 5, 3)), U.button(tr('Large group more variable'), () => set(5, 20, 3)), U.button(tr('Equal spread'), () => set(10, 10, 1))));
    return { draw, stop: () => st.running && st.running() };
  };

  /* ---------- 10. Outliers and robustness ---------- */
  LESSONS.outliers = ctx => {
    const orig = () => ({ A: D.silk('Male', 'Control', 6), B: D.silk('Male', 'Compound X', 6) });
    let st = Object.assign(orig(), { frozen: null });
    const dp = panel(tr('Day 6 weights (drag a dot): mean ± SD')), bx = panel(tr('Box plot: median and quartiles'));
    const out = el('div', { class: 'readout' });
    ctx.fig.append(row(dp.fig, bx.fig), out);
    const groups = () => [{ name: tr('Control'), values: st.A.values, ids: st.A.ids }, { name: tr('Compound X'), values: st.B.values, ids: st.B.ids }];
    const odd = () => st.B.values.indexOf(Math.max(...st.B.values));
    function draw() {
      const th = ctx.th(), top = Math.max(1000, Math.ceil(Math.max(...st.A.values, ...st.B.values) * 1.08 / 100) * 100), dom = st.frozen || [300, top];
      dp.set(C.dotPlot(groups(), th, 380, 300, { summary: 'mean-sd', drag: true, yTitle: tr('Weight (mg)'), domain: dom, unit: 'mg', caption: false }));
      bx.set(C.boxPlot(groups(), th, 320, 300, { yTitle: tr('Weight (mg)'), domain: dom }));
      const dA = describe(st.A.values), dB = describe(st.B.values), w = welch(st.B.values, st.A.values), m = mannWhitney(st.B.values, st.A.values);
      const flagged = groups().flatMap(g => { const d = S.describe(g.values); return g.values.map((v, i) => [v, g.ids[i], g.name]).filter(([v]) => v < d.q1 - 1.5 * d.iqr || v > d.q3 + 1.5 * d.iqr); });
      readout(out, [[tr('Control'), tr('mean {m}, median {md}, SD {sd} mg', { m: f(dA.mean), md: f(dA.median), sd: f(dA.sd) })], [tr('Compound X'), tr('mean {m}, median {md}, SD {sd} mg', { m: f(dB.mean), md: f(dB.median), sd: f(dB.sd) })],
        [tr("Welch's t test"), pLine(w)], [tr('Mann-Whitney U test'), pLine(m)],
        [tr('Beyond 1.5 × IQR'), flagged.length ? flagged.map(([v, id, gn]) => tr('{id} ({g}): {v} mg', { id, g: gn, v: f(v) })).join('; ') : tr('none'), tr('Candidates to check, never removed automatically')]]);
    }
    U.draggable(dp.holder, (g, i, v, dom) => { (g ? st.B : st.A).values[i] = Math.round(v); st.frozen = dom; draw(); }, () => { st.frozen = null; draw(); });
    const heavy = st.B.ids[odd()];
    const sl = U.slider({ label: tr('Weight of larva {id}', { id: heavy }), min: 300, max: 2500, step: 10, value: 890, fmt: v => tr('{v} mg', { v: v.toLocaleString('en-GB') }),
      onInput: v => { st.B.values[st.B.ids.indexOf(heavy)] = v; draw(); } });
    ctx.ctl.append(sl, el('div', { class: 'btns' }, U.button(tr('Put the example data back'), () => { st = Object.assign(orig(), { frozen: null }); sl.set(890); draw(); })));
    return { draw };
  };

  /* ---------- the Learn view ---------- */
  let text = null, current = null, mountEl = null, themeOf = null, nav = null;
  function mount(container, lessonsText, getTheme) {
    text = lessonsText; mountEl = container; themeOf = getTheme;
    nav = el('nav', { class: 'lessons', 'aria-label': tr('Lessons') });
    text.lessons.forEach((l, i) => nav.append(el('button', { type: 'button', 'data-id': l.id, onclick: () => open(l.id) },
      el('span', { class: 'n', text: String(i + 1) }), el('span', { class: 't' }, el('b', { text: l.title }), el('small', { text: l.short })))));
    nav.append(el('button', { type: 'button', 'data-id': TESTS, onclick: () => openTests() },
      el('span', { class: 'n', text: 'T' }), el('span', { class: 't' }, el('b', { text: tr('Test explainers') }), el('small', { text: tr('All {n} tests', { n: Object.keys(text.tests || {}).length }) }))));
    container.replaceChildren(nav, el('article', { class: 'lesson', tabindex: '-1' }));
    open(text.lessons[0].id);
  }
  /* the test explainers of lessons.json ("tests"): each test names the lesson that teaches it; nothing is copied here */
  const TESTS = '_tests';
  const testsOf = lid => Object.keys((text && text.tests) || {}).filter(t => text.tests[t].lesson === lid);
  function openTests(tid) {
    openCount++;   /* a lesson still waiting for the engine must not replace this page */
    const T = (text && text.tests) || {};
    if (tid !== undefined && !T[tid]) return;
    if (current && current.stop) current.stop();
    current = null;
    for (const b of nav.children) b.setAttribute('aria-current', b.dataset.id === TESTS ? 'true' : 'false');
    let art;
    if (tid === undefined) {
      const fam = [...new Set(Object.values(T).map(t => t.family))];
      art = el('article', { class: 'lesson tests', tabindex: '-1' },
        el('header', {}, el('h2', { text: tr('Test explainers') })),
        ...fam.map(fm => el('section', { class: 'plain' }, el('h3', { text: fm[0].toUpperCase() + fm.slice(1) }),
          el('ul', {}, Object.keys(T).filter(t => T[t].family === fm).map(t => el('li', {}, U.button(T[t].name, () => openTests(t), 'link'), ' ', T[t].answers))))));
    } else {
      const t = T[tid], lesson = text.lessons.find(l => l.id === t.lesson);
      art = el('article', { class: 'lesson tests', tabindex: '-1', 'data-test': tid },
        el('header', {}, el('span', { class: 'kicker', text: tr('Test guide') }), el('h2', { text: t.name }), el('p', { class: 'short', text: t.answers })),
        el('section', { class: 'plain' }, el('h3', { text: tr('How it works') }), md(t.plain, 'p')),
        el('details', { class: 'formal-fold' }, el('summary', { text: tr('Textbook wording (optional)') }), el('div', { class: 'formal' }, md(t.formal, 'p'))),
        el('footer', {}, U.button(tr('← All test explainers'), () => openTests()), root.TallyOnePager && root.TallyOnePager.has(tid) ? U.button(tr('Example and how to report'), e => root.TallyOnePager.open(tid, e.currentTarget), 'opl-link') : null, lesson ? U.button(tr('Lesson: {title}', { title: lesson.title }), () => open(lesson.id), 'primary') : el('span')));
    }
    mountEl.querySelector('article.lesson').replaceWith(art);
    art.scrollTop = 0;
  }
  let openCount = 0;   /* a queued open is dropped when the user has opened another lesson meanwhile */
  function open(lid) {
    const k = text.lessons.findIndex(l => l.id === lid);
    if (k < 0) return;
    /* the lessons need the main engine: if it is still loading, open the lesson once it is there */
    const mine = ++openCount;
    if (!eng()) {
      const sorry = () => { if (mine !== openCount) return; mountEl.querySelector('article.lesson').replaceWith(el('article', { class: 'lesson', tabindex: '-1' }, el('p', { text: tr('The statistics engine could not be loaded, so the lessons cannot show numbers. Please reload the page.') }))); };
      if (root.TallyEngine && root.TallyEngine.ready) root.TallyEngine.ready.then(() => { if (mine !== openCount) return; if (eng()) open(lid); else sorry(); }, sorry); else sorry();
      return;
    }
    const L = text.lessons[k];
    if (current && current.stop) current.stop();
    for (const b of nav.children) b.setAttribute('aria-current', b.dataset.id === lid ? 'true' : 'false');
    const ctl = el('div', { class: 'controls' }), fig = el('div', { class: 'figure' });
    const art = el('article', { class: 'lesson', tabindex: '-1' },
      el('header', {}, el('span', { class: 'kicker', text: tr('Lesson {k} of {n}', { k: k + 1, n: text.lessons.length }) }), el('h2', { text: L.title }), el('p', { class: 'short', text: L.short })),
      el('div', { class: 'lbody' },
        el('div', { class: 'side' },
          el('section', { class: 'plain' }, el('h3', { text: tr('How it works') }), el('ol', {}, L.plain.map(p => md(p, 'li')))),
          el('section', { class: 'try' }, el('h3', { text: tr('Try it yourself') }), el('ul', {}, L.try.map(t => md(t, 'li')))),
          el('p', { class: 'takeaway' }, el('b', { text: tr('Key idea: ') }), L.takeaway),
          el('details', { class: 'formal-fold' }, el('summary', { text: tr('Textbook wording (optional)') }), el('div', { class: 'formal' }, md(L.formal, 'p'))),
          testsOf(lid).length ? el('section', { class: 'try' }, el('h3', { text: tr('Tests that use this idea') }), el('ul', {}, testsOf(lid).map(t => el('li', {}, U.button(text.tests[t].name, () => openTests(t), 'link'))))) : null),
        el('section', { class: 'play', 'aria-label': tr('Interactive figure') }, ctl, fig)),
      el('footer', {}, k > 0 ? U.button('← ' + text.lessons[k - 1].title, () => open(text.lessons[k - 1].id)) : el('span'),
        k < text.lessons.length - 1 ? U.button(text.lessons[k + 1].title + ' →', () => open(text.lessons[k + 1].id), 'primary') : el('span')));
    mountEl.querySelector('article.lesson').replaceWith(art);
    current = LESSONS[L.id]({ ctl, fig, th: themeOf });
    current.draw();
    art.scrollTop = 0;
    if (root.TallyApp && root.TallyApp.lessonOpened) root.TallyApp.lessonOpened(lid);
  }
  const redraw = () => { if (current && eng()) current.draw(); };

  root.Learn = { mount, open, openTests, testsOf, redraw, swText, SW_WORDS, rateBars };
})(typeof globalThis !== 'undefined' ? globalThis : this);

// Batch 4, group 5 (24 Nov 2026): linear-plateau and quadratic-plateau fits at the results level (fits.mjs plateau): the
// join point and plateau with delta-method SEs and Wald limits against R 4.3.3 nls (refs-batch4.json cases
// 10.17.plateau.*; the join's SE also equals nlraa SSquadp3xs, asserted in refs_batch4.R), units (holders), refusals.
// The fits themselves are tested in ../../nls/test/batch4.test.mjs. Run: node --test engine/results/test/plateau.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../fits.mjs';

const F = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch4.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
const bracket = (ci, est, what) => assert.ok(Array.isArray(ci) && ci[0] < ci[1] && ci[0] < est && est < ci[1], `${what}: ${JSON.stringify(ci)} around ${est}`);
const par = (r, name) => r.parameters.find(p => p.name === name);
const D = c => ({ x: c.args.x, y: c.args.y });

for (const id of ['10.17.plateau.clear', '10.17.plateau.noisy', '10.17.plateau.noplateau']) test(id + ': linear plateau: parameters, join point and plateau with SEs and Wald limits as R', () => {
  const c = REF.get(id), e = c.expect.linearPlateau, r = F.plateau(D(c), { model: 'linear', level: c.args.conf });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'linearplateau'); assert.equal(r.n, e.n); assert.equal(r.df, e.df); assert.equal(r.unit, 'values');
  for (const k of ['a', 'b', 'c']) { const p = par(r, k); close(p.estimate, e.estimates[k], 1e-6, k); close(p.se, e.se[k], 1e-6, 'se ' + k); close(p.wald[0], e.ci95[k].lower, 1e-6, 'lower ' + k); close(p.wald[1], e.ci95[k].upper, 1e-6, 'upper ' + k); bracket(p.wald, p.estimate, k); }
  close(r.derived.joinPoint.estimate, e.estimates.c, 1e-6, 'join'); close(r.derived.joinPoint.se, e.se.c, 1e-6, 'join se'); assert.equal(r.derived.joinPoint.method, 'parameter_c');
  const pl = e.derived.plateau; close(r.derived.plateau.estimate, pl.estimate, 1e-6, 'plateau'); close(r.derived.plateau.se, pl.se, 1e-6, 'plateau se'); close(r.derived.plateau.wald[0], pl.lower, 1e-6, 'plateau lower'); close(r.derived.plateau.wald[1], pl.upper, 1e-6, 'plateau upper');
  assert.equal(r.derived.plateau.method, 'delta_method'); bracket(r.derived.plateau.wald, r.derived.plateau.estimate, 'plateau'); bracket(r.derived.joinPoint.wald, r.derived.joinPoint.estimate, 'join');
  close(r.sigma, e.sigma, 1e-8, 'sigma'); close(r.rss, e.rss, 1e-8, 'rss'); close(r.aic, e.aic, 1e-8, 'AIC'); close(r.bic, e.bic, 1e-8, 'BIC'); sound(r, id);
  // data whose curve is still rising at the largest dose: the linear plateau fits (R gives the same numbers), flagged because the other model finds no plateau
  assert.equal(r.warnings.includes('other_plateau_model_finds_no_plateau'), id === '10.17.plateau.noplateau');
});

for (const id of ['10.17.plateau.clear', '10.17.plateau.noisy']) test(id + ': quadratic plateau: parameters, join point and plateau by the delta method as R (join SE as nlraa SSquadp3xs)', () => {
  const c = REF.get(id), e = c.expect.quadraticPlateau, r = F.plateau(D(c), { model: 'quadratic', level: c.args.conf }), T = 2e-6;   // R's fit stops at 1e-6
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'quadraticplateau'); assert.equal(r.df, e.df);
  for (const k of ['a', 'b', 'q']) { const p = par(r, k); close(p.estimate, e.estimates[k], T, k); close(p.se, e.se[k], T, 'se ' + k); close(p.wald[0], e.ci95[k].lower, T, 'lower ' + k); close(p.wald[1], e.ci95[k].upper, T, 'upper ' + k); bracket(p.wald, p.estimate, k); }
  for (const k of ['joinPoint', 'plateau']) {
    const d = r.derived[k], x = e.derived[k];
    close(d.estimate, x.estimate, T, k); close(d.se, x.se, 5e-6, k + ' se'); close(d.wald[0], x.lower, 5e-6, k + ' lower'); close(d.wald[1], x.upper, 5e-6, k + ' upper'); assert.equal(d.method, 'delta_method'); bracket(d.wald, d.estimate, k);
  }
  const xs = c.expect.quadraticPlateauNlraaXs;
  if (xs && xs.se && Number.isFinite(xs.se.xs)) close(r.derived.joinPoint.se, xs.se.xs, 1e-4, 'nlraa SE of the join');
  close(r.aic, e.aic, 1e-8, 'AIC'); close(r.sigma, e.sigma, 1e-8, 'sigma'); sound(r, id);
  // the plain quadratic's optimum lies above the quadratic-plateau join (the overestimate the research card names)
  assert.ok(c.expect.quadratic.optimumX > r.derived.joinPoint.estimate);
});

test('no plateau: refused with the reason; the join point beyond the data is given beside it, never as a result', () => {
  const np = REF.get('10.17.plateau.noplateau'), al = REF.get('10.17.plateau.alllow');
  const q = F.plateau(D(np), { model: 'quadratic' });
  assert.equal(q.ok, false); assert.equal(q.analysis, 'quadraticplateau'); assert.equal(q.reason, 'no_plateau'); assert.equal(q.parameters, undefined); assert.equal(q.derived, undefined);
  close(q.joinPoint, np.expect.quadraticPlateau.derived.joinPoint.estimate, 1e-6, 'join beyond the largest x'); assert.ok(q.joinPoint > Math.max(...np.args.x)); sound(q, 'noplateau');
  for (const model of ['linear', 'quadratic']) { const r = F.plateau(D(al), { model }); assert.equal(r.ok, false); assert.equal(r.reason, 'no_plateau', model); assert.equal(r.joinPoint, undefined); sound(r, 'alllow'); }
});

test('units: with holders (plots) the fit is to the holder means and n is the number of holders', () => {
  // 12 plots, 3 plants each: the plants are not the units
  const dose = [0, 0, 20, 20, 40, 40, 60, 60, 80, 80, 100, 100], x = [], y = [], holder = [], mx = [], my = [];
  dose.forEach((d, p) => { const base = 2 + 0.1 * Math.min(d, 55) + 0.3 * Math.sin(3 * p + 1); let s = 0; for (let k = 0; k < 3; k++) { const v = base + 0.2 * Math.cos(7 * k + p); x.push(d); y.push(v); holder.push('plot' + p); s += v; } mx.push(d); my.push(s / 3); });
  for (const model of ['linear', 'quadratic']) {
    const r = F.plateau({ x, y, holder }, { model }), direct = F.plateau({ x: mx, y: my }, { model }), plants = F.plateau({ x, y }, { model });
    assert.equal(r.ok, true, r.reason); assert.equal(r.n, 12); assert.equal(r.df, 9); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r.counts, { values: 36, holders: 12 });
    close(r.derived.joinPoint.estimate, direct.derived.joinPoint.estimate, 1e-9, 'join'); close(r.derived.joinPoint.se, direct.derived.joinPoint.se, 1e-9, 'se'); close(r.sigma, direct.sigma, 1e-9, 'sigma');
    assert.equal(plants.n, 36); assert.equal(plants.df, 33);
  }
  // a holder measured at two doses cannot be averaged to one point
  const bad = holder.slice(); bad[6] = 'plot0';   // a plant at dose 20 booked to a plot at dose 0
  assert.equal(F.plateau({ x, y, holder: bad }).reason, 'holder_spans_several_x');
  assert.equal(F.plateau({ x, y, holder: holder.slice(1) }).reason, 'holders_length_differs'); assert.equal(F.plateau({ x, y, holder: holder.map((h, i) => (i ? h : null)) }).reason, 'holder_missing');
});

test('rules that always hold at this level: row order and units', () => {
  const c = REF.get('10.17.plateau.noisy'), { x, y } = c.args, idx = x.map((_, i) => (i * 5) % x.length);
  for (const model of ['linear', 'quadratic']) {
    const r = F.plateau({ x, y }, { model }), o = F.plateau({ x: idx.map(i => x[i]), y: idx.map(i => y[i]) }, { model }), u = F.plateau({ x: x.map(v => v / 1000), y: y.map(v => 10 * v + 3) }, { model });
    for (const k of ['joinPoint', 'plateau']) { close(o.derived[k].estimate, r.derived[k].estimate, 1e-8, 'order ' + k); close(o.derived[k].se, r.derived[k].se, 1e-7, 'order se ' + k); }
    close(u.derived.joinPoint.estimate, r.derived.joinPoint.estimate / 1000, 1e-7, 'join in other units'); close(u.derived.joinPoint.se, r.derived.joinPoint.se / 1000, 1e-6, 'join se');
    close(u.derived.plateau.estimate, 10 * r.derived.plateau.estimate + 3, 1e-7, 'plateau in other units'); close(u.derived.plateau.se, 10 * r.derived.plateau.se, 1e-6, 'plateau se');
  }
});

test('refusals: a reason, never a number', () => {
  const x = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4], y = [0.1, -0.1, 1.2, 0.9, 2.1, 1.8, 2.3, 2.0, 2.2, 2.05];
  const Rz = (data, o) => { const r = F.plateau(data, o); assert.equal(r.ok, false); return r.reason; };
  assert.equal(Rz(null), 'columns_missing'); assert.equal(Rz([1, 2]), 'columns_missing'); assert.equal(Rz({ x }), 'columns_missing'); assert.equal(Rz({ x, y: y.slice(1) }), 'lengths_differ');
  assert.equal(Rz({ x, y: y.map((v, i) => (i === 2 ? null : v)) }), 'missing_values'); assert.equal(Rz({ x, y: y.map((v, i) => (i === 2 ? NaN : v)) }), 'missing_values');
  assert.equal(Rz({ x, y: y.map((v, i) => (i === 2 ? '1' : v)) }), 'values_not_numbers'); assert.equal(Rz({ x: x.map((v, i) => (i === 2 ? Infinity : v)), y }), 'values_not_numbers');
  assert.equal(Rz({ x, y }, { level: 2 }), 'bad_level'); assert.equal(Rz({ x, y }, { model: 'cubic' }), 'bad_model'); assert.equal(Rz({ x: [0, 0, 1, 1, 1], y: [1, 2, 3, 4, 5] }), 'too_few_levels');
  assert.equal(Rz({ x: [], y: [] }), 'no_values'); assert.equal(Rz({ x: [0, 1, 2], y: [0, 1, 1] }), 'too_few_levels'); assert.equal(Rz({ x, y: y.map((v, i) => (i === 0 ? 1e80 : v)) }), 'values_too_large');
  // an exact fit: no residual to measure uncertainty from
  const exact = F.plateau({ x: [0, 1, 2, 3, 4, 5, 6], y: [0, 1, 2, 2.5, 2.5, 2.5, 2.5] }, { model: 'linear' });
  assert.equal(exact.ok, false); assert.ok(['exact_fit', 'join_at_measured_x'].includes(exact.reason), exact.reason);
  // the join exactly on a measured x (a corner of the sum of squares): the fit is returned, the join without a standard
  // error and with the reason (review of batch 4; the numbers are checked in plateau-corner.test.mjs)
  const corner = F.plateau({ x, y: [0.1, -0.1, 1.05, 0.95, 2.1, 1.9, 2.05, 1.95, 2.02, 1.98] }, { model: 'linear' });
  assert.equal(corner.ok, true, corner.reason); assert.equal(corner.derived.joinPoint.estimate, 2); assert.equal(corner.derived.joinPoint.se, null); assert.equal(corner.derived.joinPoint.wald, null);
  assert.equal(corner.derived.joinPoint.reason, 'not_computable'); assert.equal(corner.derived.joinPoint.why, 'join_at_measured_x'); assert.equal(corner.joinAtMeasuredX, true);
});

test('awkward inputs: a result whose every interval brackets its estimate, or a refusal with a reason; no NaN or Infinity; the join inside the data', () => {
  const xs = [[0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [-50, -50, -20, -20, 0, 0, 10, 10, 30, 30, 90, 90], [1e-9, 1e-9, 2e-9, 2e-9, 3e-9, 3e-9, 4e-9, 4e-9, 5e-9, 5e-9, 6e-9, 6e-9], [1e6, 1e6, 2e6, 2e6, 3e6, 3e6, 4e6, 4e6, 5e6, 5e6, 6e6, 6e6]];
  const shapes = [t => Math.min(t, 0.45), t => Math.min(t, 0.9), t => Math.min(t, 0.1), t => t, t => t * t, t => Math.sqrt(t), t => -Math.min(t, 0.5), t => 1 - (1 - Math.min(t, 0.6) / 0.6) ** 2, () => 1, t => (t > 0.5 ? 1 : 0), t => Math.sin(6 * t)];
  let fitted = 0, refused = 0;
  for (const x of xs) for (const sh of shapes) for (const noise of [0, 0.02, 0.3]) for (const scale of [1, 1e-6, 1e5]) for (const model of ['linear', 'quadratic']) {
    const lo = Math.min(...x), span = Math.max(...x) - lo, y = x.map((v, i) => scale * (sh((v - lo) / span) + noise * Math.sin(12.9898 * (i + 1)) * Math.cos(78.233 * i)));
    const r = F.plateau({ x, y }, { model }), what = `${model}, shape ${shapes.indexOf(sh)}, noise ${noise}, scale ${scale}, x0 ${x[0]}`;
    sound(r, what);
    if (!r.ok) { assert.equal(typeof r.reason, 'string', what); refused++; continue; }
    fitted++;
    for (const p of r.parameters) { if (p.wald === null) assert.equal(p.reason, 'not_computable', what); else bracket(p.wald, p.estimate, what + ' ' + p.name); }
    for (const k of ['joinPoint', 'plateau']) { const d = r.derived[k]; if (d.wald === null) { assert.equal(d.reason, 'not_computable', what); assert.equal(d.se, null); } else bracket(d.wald, d.estimate, what + ' ' + k); }
    assert.ok(r.derived.joinPoint.estimate < r.largestX && r.derived.joinPoint.estimate > lo, what + ': join inside the data');
    assert.ok(r.levelsOnPlateau >= 1, what); assert.equal(r.warnings.includes('plateau_rests_on_one_x_level'), r.levelsOnPlateau === 1, what);
  }
  assert.ok(fitted > 100 && refused > 100, `fitted ${fitted}, refused ${refused}`);
});

// Review fix 3 (24 Nov 2026): through the results level too (each id also tries the other model for its warning).
for (const model of ['linear', 'quadratic']) test(`speed: the ${model}-plateau result with 10,000 different x comes back in under 5 seconds`, () => {
  const x = [], y = [];
  for (let i = 0; i < 10000; i++) { const v = i / 100; x.push(v); y.push(2 + 0.2 * Math.min(v, 60) - (0.2 / 120) * Math.min(v, 60) ** 2 + 0.3 * Math.sin(12.9898 * (i + 1)) * Math.cos(78.233 * i)); }
  const t0 = performance.now(), r = F.plateau({ x, y }, { model }), ms = performance.now() - t0;
  assert.ok(ms < 5000, `took ${Math.round(ms)} ms`); sound(r, model);
  if (model === 'quadratic') { assert.equal(r.ok, true, r.reason); assert.ok(Math.abs(r.derived.joinPoint.estimate - 60) < 2, 'join ' + r.derived.joinPoint.estimate); assert.equal(r.n, 10000); }
  else assert.ok(r.ok || r.reason === 'join_at_measured_x', r.reason);   // the known limit (see ../../nls/test/batch4.test.mjs)
});

// Review fix 4 (24 Nov 2026): step-like data, where the rise happens between the first two x: the quadratic plateau has
// nothing to place its join with. The refusal carries a plain listed reason, not the fitter's internal one.
test('quadratic plateau on step-like data is refused as join_not_determined (not rank_deficient)', () => {
  const r = F.plateau({ x: [0, 50, 100, 150], y: [1.15, 5.93, 5.98, 5.58] }, { model: 'quadratic' });
  assert.equal(r.ok, false); assert.equal(r.analysis, 'quadraticplateau'); assert.equal(r.reason, 'join_not_determined'); assert.equal(r.parameters, undefined); sound(r, 'step');
});

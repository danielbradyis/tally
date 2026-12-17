// NOEC and LOEC (results/noec.mjs; catalogue 18.17). References: refs-noec.json, made by
// docs/jobs/dixon-noec/make_refs_noec.py (NumPy and SciPy; versions inside): Dunnett's adjusted P and critical values by a
// two-dimensional integral in SciPy (scipy.stats.dunnett agrees with it within its Monte Carlo error, 2e-4, asserted
// in the script); Jonckheere-Terpstra by counting, with the exact P from a full listing of arrangements and the
// normal approximation; NOEC and LOEC by OECD's definition, decided in Python.
// Tolerances: means, t, standard errors 1e-10 relative; Dunnett P 1e-8; critical values 1e-7; trend P 1e-12.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../noec.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-noec.json', import.meta.url), 'utf8'));
const N = await load();
const DIRS = { 'two-sided': 'two-sided', decrease: 'less', increase: 'greater' };
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const input = c => c.concentrations.map((x, i) => ({ concentration: x, values: c.groups[i] }));
const CASES = Object.entries(REF.cases);
const sameDecision = (r, w, what) => { assert.equal(r.noec, w.noec, what + ' noec'); assert.equal(r.loec, w.loec, what + ' loec'); assert.equal(r.status, w.status, what + ' status'); };

test('Dunnett route: means, pooled variance, t, adjusted P, NOEC and LOEC as the reference, every case and direction', () => {
  for (const [name, c] of CASES) for (const [dir, alt] of Object.entries(DIRS)) {
    const r = N.noec(input(c), { direction: dir }), w = c.dunnett, t = w.table, what = `${name} ${dir}`;
    assert.ok(r.ok, what + ' ' + r.reason);
    assert.equal(r.test.df, t.df); near(r.test.mse, t.mse, 1e-10, what + ' mse');
    near(r.control.mean, t.means[0], 1e-12, what); near(r.control.sd, t.sds[0], 1e-10, what); assert.equal(r.control.n, t.n[0]);
    near(r.test.critical, t.critical[dir === 'two-sided' ? 'two-sided' : 'one-sided']['0.95'], 1e-7, what + ' critical');
    r.concentrations.forEach((q, i) => {
      assert.equal(q.concentration, c.concentrations[i + 1]); assert.equal(q.n, t.n[i + 1]);
      near(q.mean, t.means[i + 1], 1e-12, what + ' mean'); near(q.sd, t.sds[i + 1], 1e-10, what + ' sd'); near(q.se, t.se[i], 1e-10, what + ' se');
      near(q.t, t.t[i], 1e-10, what + ' t'); near(q.p, t.p[alt][i], 1e-8, what + ' p');
      assert.equal(q.significant, t.p[alt][i] < 0.05, what + ' significant');
      near(q.msd, r.test.critical * q.se, 1e-13, what + ' msd');
    });
    sameDecision(r, w[dir], what);
    assert.deepEqual(r.notSignificantAboveLoec ?? [], w[dir].notSignificantAboveLoec ?? [], what);
    assert.equal(r.warnings.includes('not_significant_above_loec'), (w[dir].notSignificantAboveLoec ?? []).length > 0, what);
  }
});

test('Dunnett critical values at alpha 0.10 and 0.01 as the reference', () => {
  for (const [name, c] of CASES) for (const [alpha, level] of [[0.1, '0.9'], [0.01, '0.99']]) for (const dir of ['two-sided', 'decrease']) {
    const r = N.noec(input(c), { direction: dir, alpha });
    near(r.test.critical, c.dunnett.table.critical[dir === 'two-sided' ? 'two-sided' : 'one-sided'][level], 1e-7, `${name} ${dir} ${alpha}`);
    assert.equal(r.alpha, alpha);
  }
});

test('one concentration and a control: Dunnett is Student\'s t test (asserted against scipy.stats.ttest_ind in the script)', () => {
  const c = REF.cases.one_concentration, r = N.noec(input(c));
  assert.equal(r.concentrations.length, 1); near(r.concentrations[0].p, c.dunnett.table.p['two-sided'][0], 1e-10, 'p');
  assert.equal(r.status, 'below_lowest_tested_concentration'); assert.equal(r.noec, null); assert.equal(r.loec, 10);
});

test('step-down Jonckheere-Terpstra, normal approximation (ties allowed): every step and the NOEC as the reference', () => {
  for (const [name, c] of CASES) for (const dir of Object.keys(DIRS)) {
    const r = N.noec(input(c), { method: 'jonckheere_step_down', direction: dir, trend: { method: 'normal' } }), w = c.jtNormal[dir], what = `${name} ${dir}`;
    assert.ok(r.ok, what + ' ' + r.reason);
    assert.equal(r.steps.length, w.steps.length, what + ' steps');
    r.steps.forEach((s, i) => {
      const e = w.steps[i];
      assert.equal(s.highestConcentration, e.highest); assert.equal(s.groups, e.groups); assert.equal(s.statistic, e.statistic);
      near(s.p, e.p, 1e-12, what + ' p'); assert.equal(s.significant, e.significant); assert.equal(s.pMethod, 'normal'); assert.equal(s.step, i + 1);
    });
    sameDecision(r, w, what);
    r.concentrations.forEach(q => assert.equal(q.effect, w.loec !== null && q.concentration >= w.loec, what + ' effect'));
  }
});

test('step-down Jonckheere-Terpstra, exact P (no ties): as the full listing of arrangements', () => {
  const c = REF.cases.small_exact;
  for (const dir of Object.keys(DIRS)) for (const trend of [{ method: 'exact' }, undefined]) {
    const r = N.noec(input(c), { method: 'jonckheere_step_down', direction: dir, trend }), w = c.jtExact[dir];
    assert.equal(r.steps.length, w.steps.length);
    r.steps.forEach((s, i) => { assert.equal(s.statistic, w.steps[i].statistic); near(s.p, w.steps[i].p, 1e-12, dir + ' p'); assert.equal(s.pMethod, 'exact'); });
    sameDecision(r, w, dir);
  }
});

test('step-down with ties and no method named: seeded Monte Carlo, repeatable, same decision as the normal approximation here', () => {
  const c = REF.cases.counts_with_ties, opt = { method: 'jonckheere_step_down', direction: 'decrease' };
  const r = N.noec(input(c), opt), again = N.noec(input(c), opt), w = c.jtNormal.decrease;
  assert.deepEqual(r, again);
  assert.ok(r.steps.every(s => s.pMethod === 'montecarlo' && s.mcse >= 0));
  sameDecision(r, w, 'ties');
  // the Monte Carlo P estimates the permutation P, listed in full in the reference for the steps with 3 and 2 groups
  // (the normal approximation is far from it in so small a step: 0.30 against 0.40 with 2 groups)
  let checked = 0;
  for (const s of r.steps) {
    const e = c.permutation[String(s.groups)]; if (!e) continue;
    assert.equal(s.statistic, e.statistic); assert.ok(Math.abs(s.p - e.pLess) <= 4 * s.mcse + 1e-12, `${s.groups} groups: ${s.p} vs ${e.pLess} (mcse ${s.mcse})`); checked++;
  }
  assert.equal(checked, 2);
  const other = N.noec(input(c), { ...opt, trend: { seed: 5, B: 2000 } });
  assert.notDeepEqual(other.steps.map(s => s.p), r.steps.map(s => s.p));
});

test('experimental units: organisms inside vessels give n = vessels; without vessels the result warns', () => {
  const d = REF.nested, withVessels = d.concentrations.map((x, i) => ({ concentration: x, values: d.values[i], vessels: d.vessels[i] }));
  for (const [dir, alt] of Object.entries(DIRS)) {
    const r = N.noec(withVessels, { direction: dir }), w = d.byVessel;
    assert.equal(r.unit, 'vessel_means'); assert.deepEqual(r.counts, { groups: 4, concentrations: 3, units: 12, values: 72 });
    assert.equal(r.control.n, 3); assert.ok(r.concentrations.every(q => q.n === 3)); assert.equal(r.test.df, 8);
    assert.ok(!r.warnings.includes('no_vessels_given_each_value_taken_as_one_vessel'));
    r.concentrations.forEach((q, i) => { near(q.mean, w.table.means[i + 1], 1e-12, 'mean'); near(q.t, w.table.t[i], 1e-10, 't'); near(q.p, w.table.p[alt][i], 1e-8, 'p'); });
    sameDecision(r, w[dir], 'by vessel ' + dir);
    // the same numbers with every organism taken as a unit: 18 per group, far smaller P, a lower NOEC, and a warning
    const wrong = N.noec(d.concentrations.map((x, i) => ({ concentration: x, values: d.values[i] })), { direction: dir }), ww = d.byOrganismWrong;
    assert.equal(wrong.unit, 'values'); assert.equal(wrong.control.n, 18); assert.equal(wrong.test.df, 68);
    assert.ok(wrong.warnings.includes('no_vessels_given_each_value_taken_as_one_vessel'));
    sameDecision(wrong, ww[dir], 'by organism ' + dir);
  }
  assert.equal(d.byVessel.decrease.noec, 100); assert.equal(d.byOrganismWrong.decrease.noec, 10);   // what the mistake costs here
  const jt = N.noec(withVessels, { method: 'jonckheere_step_down', direction: 'decrease', trend: { method: 'normal' } });
  assert.equal(jt.unit, 'vessel_means'); assert.equal(jt.counts.units, 12); sameDecision(jt, d.jtNormalByVessel.decrease, 'trend by vessel');
  near(jt.steps[0].p, d.jtNormalByVessel.decrease.steps[0].p, 1e-12, 'trend p');
  // `holders` is read as `vessels`; one value per vessel is the same as no vessels, without the warning
  assert.deepEqual(N.noec(d.concentrations.map((x, i) => ({ concentration: x, values: d.values[i], holders: d.vessels[i] }))), N.noec(withVessels));
  const single = d.concentrations.map((x, i) => ({ concentration: x, values: d.vesselMeans[i], vessels: ['a', 'b', 'c'] }));
  assert.deepEqual(N.noec(single).warnings, []); assert.equal(N.noec(single).concentrations[2].p, N.noec(withVessels).concentrations[2].p);
});

test('rules that always hold: group order, units of measurement, direction, alpha', () => {
  for (const [name, c] of CASES) {
    const g = input(c), r = N.noec(g, { direction: 'decrease' });
    assert.deepEqual(N.noec(g.slice().reverse(), { direction: 'decrease' }), r, name + ' order');
    const scaled = N.noec(g.map(q => ({ ...q, values: q.values.map(v => 4 * v + 16) })), { direction: 'decrease' });
    const turned = N.noec(g.map(q => ({ ...q, values: q.values.map(v => -v) })), { direction: 'increase' });
    const two = N.noec(g);
    r.concentrations.forEach((q, i) => {
      near(scaled.concentrations[i].t, q.t, 1e-9, name + ' scaled t'); near(scaled.concentrations[i].p, q.p, 1e-9, name + ' scaled p');
      near(turned.concentrations[i].p, q.p, 1e-12, name + ' turned p');
      assert.ok(Math.min(q.p, N.noec(g, { direction: 'increase' }).concentrations[i].p) <= two.concentrations[i].p + 1e-12, name + ' one-sided against two-sided');
      assert.ok(q.p >= 0 && q.p <= 1);
    });
    assert.equal(scaled.noec, r.noec); assert.equal(turned.noec, r.noec); assert.equal(turned.loec, r.loec);
    // a larger alpha can only lower the LOEC (Dunnett): the lowest significant concentration moves down or stays
    const lo = v => (v.loec === null ? Infinity : v.loec);
    assert.ok(lo(N.noec(g, { alpha: 0.1 })) <= lo(two) && lo(two) <= lo(N.noec(g, { alpha: 0.01 })), name + ' alpha');
    for (const res of [r, two, N.noec(g, { method: 'jonckheere_step_down', trend: { method: 'normal' } })]) {
      for (const note of ['oecd_guidance_prefers_ecx_to_noec', 'noec_is_a_tested_concentration_and_depends_on_spacing_and_replication', 'not_significant_does_not_mean_no_effect']) assert.ok(res.notes.includes(note), name);
      assert.ok(!/NaN|Infinity/.test(JSON.stringify(res)), name);
      assert.ok(res.noec === null || c.concentrations.slice(1).includes(res.noec));
    }
  }
});

test('a response that is not in one direction: both routes say so', () => {
  const g = input(REF.cases.not_monotone);   // only the second of four concentrations is far from the control
  const d = N.noec(g), j = N.noec(g, { method: 'jonckheere_step_down', trend: { method: 'normal' } });
  assert.equal(d.noec, 1); assert.equal(d.loec, 2); assert.deepEqual(d.notSignificantAboveLoec, [4, 8]); assert.ok(d.warnings.includes('not_significant_above_loec'));
  assert.equal(j.noec, 8); assert.equal(j.loec, null); assert.ok(j.warnings.includes('means_not_in_one_direction_trend_assumption_in_doubt'));
  const both = N.noec([{ concentration: 0, values: [10, 11, 9, 10] }, { concentration: 1, values: [15, 16, 14, 15] }, { concentration: 2, values: [5, 6, 4, 5] }]);
  assert.ok(both.warnings.includes('effects_in_both_directions')); assert.equal(both.loec, 1); assert.equal(both.noec, null);
  const steady = N.noec(input(REF.cases.effect_at_lowest), { method: 'jonckheere_step_down', direction: 'decrease', trend: { method: 'normal' } });
  assert.equal(steady.status, 'below_lowest_tested_concentration'); assert.equal(steady.steps.length, 3); assert.ok(steady.concentrations.every(q => q.effect));
});

test('refusals: nothing throws', () => {
  const ok = [{ concentration: 0, values: [1, 2, 3] }, { concentration: 1, values: [2, 3, 4] }, { concentration: 2, values: [5, 6, 8] }];
  const bad = (g, options, reason) => { let r; assert.doesNotThrow(() => { r = N.noec(g, options); }); assert.equal(r.ok, false, reason); assert.equal(r.reason, reason); assert.equal(r.analysis, 'noec'); };
  const swap = (i, patch) => ok.map((q, k) => (k === i ? { ...q, ...patch } : q));
  assert.equal(N.noec(ok).ok, true); assert.equal(N.noec(ok, null).ok, true);
  bad(null, {}, 'groups_missing'); bad({}, {}, 'groups_missing'); bad([ok[0]], {}, 'fewer_than_2_groups'); bad([ok[0], null], {}, 'group_not_an_object'); bad([ok[0], [1, 2]], {}, 'group_not_an_object');
  bad(ok, { method: 'williams' }, 'bad_method'); bad(ok, { direction: 'up' }, 'bad_direction'); bad(ok, { alpha: 0 }, 'bad_alpha'); bad(ok, { alpha: 0.6 }, 'bad_alpha'); bad(ok, { alpha: '0.05' }, 'bad_alpha');
  bad(swap(1, { concentration: -1 }), {}, 'bad_concentration'); bad(swap(1, { concentration: '1' }), {}, 'bad_concentration'); bad(swap(1, { concentration: NaN }), {}, 'bad_concentration');
  bad(swap(1, { concentration: 2 }), {}, 'concentration_repeated'); bad(swap(1, { concentration: 0 }), {}, 'more_than_one_control_group'); bad(swap(0, { concentration: 0.5 }), {}, 'no_control_group');
  bad(swap(1, { values: null }), {}, 'values_missing'); bad(swap(1, { values: [] }), {}, 'no_values'); bad(swap(1, { values: [1, null, 2] }), {}, 'missing_values');
  bad(swap(1, { values: [1, 'x', 2] }), {}, 'values_not_numbers'); bad(swap(1, { values: [1, Infinity, 2] }), {}, 'values_not_numbers'); bad(swap(1, { values: [1, 1e200, 2] }), {}, 'values_too_large');
  bad(swap(1, { vessels: ['a', 'b', 'c'] }), {}, 'vessels_in_some_groups_only');
  const v = ok.map(q => ({ ...q, vessels: ['a', 'b', 'c'] }));
  bad(v.map((q, k) => (k === 2 ? { ...q, vessels: ['a', 'b'] } : q)), {}, 'vessels_length_differs'); bad(v.map((q, k) => (k === 2 ? { ...q, vessels: ['a', '', 'c'] } : q)), {}, 'vessel_missing');
  bad(v.map((q, k) => (k === 2 ? { ...q, vessels: ['a', 'a', 'a'] } : q)), {}, 'fewer_than_2_vessels_in_a_group');   // three organisms in one vessel: one unit
  bad(swap(1, { values: [3] }), {}, 'fewer_than_2_vessels_in_a_group');
  bad(ok.map(q => ({ ...q, values: [7, 7, 7] })), {}, 'no_spread');
  bad(ok, { method: 'jonckheere_step_down', trend: { method: 'exact' } }, 'trend_test_exact_needs_no_ties');
});

test('two-sided step-down: significant steps that point in different directions are warned of; no number overflows', () => {
  // up to the top concentration the values rise steeply; without it they fall
  const g = [{ concentration: 0, values: [10, 11, 12, 13] }, { concentration: 1, values: [6, 7, 8, 9] }, { concentration: 2, values: [2, 3, 4, 5] }, { concentration: 3, values: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112] }];
  const r = N.noec(g, { method: 'jonckheere_step_down' });
  assert.deepEqual(r.steps.map(s => [s.trend, s.significant]), [['rises', true], ['falls', true], ['falls', true]]);
  assert.ok(r.warnings.includes('trend_changes_direction_between_steps')); assert.ok(r.warnings.includes('means_not_in_one_direction_trend_assumption_in_doubt'));
  const one = N.noec(g, { method: 'jonckheere_step_down', direction: 'decrease' });
  assert.equal(one.steps.length, 1); assert.equal(one.noec, 3); assert.ok(!one.warnings.includes('trend_changes_direction_between_steps'));
  const tiny = N.noec([{ concentration: 0, values: [1e-300, -1e-300, 2e-300] }, { concentration: 1, values: [1e140, 2e140, 3e140] }]);
  assert.ok(tiny.ok === false || !/NaN|Infinity/.test(JSON.stringify(tiny)));
  if (tiny.ok) assert.equal(tiny.concentrations[0].percentOfControl, null);
});

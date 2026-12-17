// Named post hoc tests (catalogue 5.22): REGWQ, SNK, Duncan and Hochberg GT2 against
// docs/jobs/partly-finish/b/refs-5.22.json (R 4.3.3: agricolae 1.3.8 span tables, base ptukey, an integral for the
// studentised maximum modulus cross-checked by mvtnorm). Tolerances: critical values and p-values solved from ptukey
// or the integral, 1e-7 relative (both sides are quadratures good to about 1e-10); agricolae's own tables 5e-7
// (it calls qtukey, which stops its search early); the mvtnorm value 1e-3 (Monte Carlo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { create as createMvt } from '../../distributions/module/tally_mvt.mjs';
import { createNamedPosthoc, NAMED_POSTHOC_METHODS } from '../namedposthoc.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/b/refs-5.22.json', import.meta.url), 'utf8'));
const dist = await loadDist();
const mvt = createMvt(dist);
const P = createNamedPosthoc({ dist, mvt });
const sets = Object.entries(refs.datasets);
const groupsOf = d => Object.entries(d.data).map(([name, values]) => ({ name, values }));
const near = (got, want, rel, label) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const err = Math.abs(got - want) / Math.max(Math.abs(want), 1e-300);
  assert.ok(err <= rel, `${label}: got ${got}, expected ${want}, relative difference ${err}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const pairOf = (r, low, high) => r.comparisons.find(c => c.low === low && c.high === high);

test('the four methods are listed', () => {
  assert.deepEqual([...NAMED_POSTHOC_METHODS].sort(), ['duncan', 'gt2', 'regwq', 'snk']);
});

test('error mean square, df, means and harmonic mean of n', () => {
  for (const [name, d] of sets) {
    const r = P.run(groupsOf(d), { method: 'snk' });
    assert.equal(r.ok, true, name);
    assert.equal(r.analysis, 'named_posthoc');
    assert.equal(r.k, d.k); assert.equal(r.df, d.df);
    near(r.mse, d.mse, 1e-12, name + ' mse');
    near(r.harmonicN, d.harmonic_n, 1e-12, name + ' harmonic n');
    for (const g of r.groups) { near(g.mean, d.mean[g.name], 1e-13, name + ' mean ' + g.name); assert.equal(g.n, d.n[g.name]); }
    noBadNumbers(r);
  }
});

test('critical values for every span: SNK, Duncan, REGWQ', () => {
  for (const [name, d] of sets) {
    for (const [method, key] of [['snk', 'snk'], ['duncan', 'duncan'], ['regwq', 'regwq']]) {
      const r = P.run(groupsOf(d), { method });
      assert.equal(r.spans.length, d.k - 1);
      const precise = [].concat(d.base_r[key + '_q_precise']);
      r.spans.forEach((s, i) => {
        assert.equal(s.span, i + 2);
        near(s.critical, precise[i], 1e-7, `${name} ${method} span ${s.span}`);
        near(s.criticalRange, precise[i] * Math.sqrt(d.mse / d.harmonic_n), 1e-7, `${name} ${method} range ${s.span}`);
      });
      const ag = d.agricolae[(method === 'regwq' ? 'regw' : method) + '_table'];
      if (Array.isArray(ag) && ag.length) {
        const agRange = d.agricolae[(method === 'regwq' ? 'regw' : method) + '_critical_range'];
        r.spans.forEach((s, i) => { near(s.critical, ag[i], 5e-7, `${name} ${method} agricolae span ${s.span}`); near(s.criticalRange, agRange[i], 5e-7, `${name} ${method} agricolae range`); });
      }
    }
  }
});

test('REGWQ levels: 1 - (1 - alpha)^(p/k) below k - 1, alpha from k - 1; critical values never fall as the span grows', () => {
  const d = refs.datasets.wide7, r = P.run(groupsOf(d), { method: 'regwq' });
  r.spans.forEach(s => near(s.level, s.span >= 6 ? 0.05 : 1 - 0.95 ** (s.span / 7), 1e-14, 'level ' + s.span));
  for (let i = 1; i < r.spans.length; i++) assert.ok(r.spans[i].critical >= r.spans[i - 1].critical);
  // in this layout the value for 6 means on its own would be below the one for 5 means: it is raised to it
  assert.equal(r.spans[4].critical, r.spans[3].critical);
  const du = P.run(groupsOf(d), { method: 'duncan' });
  du.spans.forEach(s => near(s.level, 1 - 0.95 ** (s.span - 1), 1e-14, 'duncan level'));
});

test('range statistic and its p-value for every pair (studentised range over the span)', () => {
  for (const [name, d] of sets) {
    const r = P.run(groupsOf(d), { method: 'snk' });
    assert.equal(r.comparisons.length, d.pairs.length);
    for (const p of d.pairs) {
      const c = pairOf(r, p.low, p.high);
      assert.ok(c, `${name} ${p.low}-${p.high}`);
      assert.equal(c.span, p.span);
      near(c.difference, p.difference, 1e-12, 'difference');
      near(c.statistic, p.q, 1e-12, 'q');
      // R's ptukey is a 12-point quadrature whose absolute error is about 1e-12; far tail values agree only to that
      // (the engine's studentised range is checked against mpmath to 6e-15 in engine/distributions/NOTES-MVT.md)
      if (Math.abs(c.pRange - p.p_range) > 1e-11) near(c.pRange, p.p_range, 1e-7, `${name} ${p.low}-${p.high} p`);
    }
  }
});

test('SNK and Duncan pairwise p agree with agricolae to its four printed decimals', () => {
  const d = refs.datasets.balanced5, ag = d.agricolae;
  for (const [method, col] of [['snk', ag.snk_comparison_p], ['duncan', ag.duncan_comparison_p]]) {
    const r = P.run(groupsOf(d), { method });
    ag.snk_comparison_names.forEach((nm, i) => {
      const [a, b] = nm.split(' - ');
      const c = r.comparisons.find(x => (x.low === a && x.high === b) || (x.low === b && x.high === a));
      assert.ok(Math.abs(c.pSpanLevel - col[i]) <= 5.01e-5, `${method} ${nm}: ${c.pSpanLevel} against ${col[i]}`);
    });
  }
});

test('step-down rule: a pair is different only if every wider set that holds it is rejected; decisions match the adjusted p', () => {
  for (const [name, d] of sets) {
    for (const method of ['snk', 'duncan', 'regwq']) {
      const r = P.run(groupsOf(d), { method });
      const order = r.order;
      const idx = Object.fromEntries(order.map((n, i) => [n, i]));
      const crit = Object.fromEntries(r.spans.map(s => [s.span, s.critical]));
      for (const c of r.comparisons) {
        const i = idx[c.low], j = idx[c.high];
        // from the reference critical values alone: every set of adjacent ordered means holding i..j must be rejected
        let all = true;
        for (let a = 0; a <= i; a++) for (let b = j; b < order.length; b++) {
          const wide = pairOf(r, order[a], order[b]);
          if (!(wide.statistic >= crit[b - a + 1])) all = false;
        }
        assert.equal(c.different, all, `${name} ${method} ${c.low}-${c.high}`);
        assert.equal(c.different, c.pAdjusted < r.alpha, `${name} ${method} ${c.low}-${c.high} p ${c.pAdjusted}`);
        assert.ok(c.pAdjusted >= c.pSpanLevel - 1e-15 && c.pAdjusted <= 1);
      }
    }
  }
});

test('a non-significant wide range protects the pairs inside it (constructed)', () => {
  // the range over all three means is not significant, so no pair inside it is declared different
  const g = [{ name: 'a', values: [10, 11, 12, 13, 14] }, { name: 'b', values: [11.5, 12.5, 13.5, 14.5, 15.5] }, { name: 'c', values: [12.3, 13.3, 14.3, 15.3, 16.3] }];
  const r = P.run(g, { method: 'snk' });
  for (const c of r.comparisons) assert.equal(c.different, false);
  assert.deepEqual(r.subsets, [['a', 'b', 'c']]);
});

test('homogeneous subsets: balanced5', () => {
  const d = refs.datasets.balanced5;
  // order a e b c d; from the reference p-values: SNK separates {a,e} {b,c} {d}; REGWQ the same here
  assert.deepEqual(P.run(groupsOf(d), { method: 'snk' }).subsets, [['a', 'e'], ['b', 'c'], ['d']]);
  assert.deepEqual(P.run(groupsOf(d), { method: 'snk' }).order, ['a', 'e', 'b', 'c', 'd']);
});

test('Hochberg GT2: critical value, p and simultaneous interval for every pair', () => {
  for (const [name, d] of sets) {
    const r = P.run(groupsOf(d), { method: 'gt2' });
    assert.equal(r.ok, true);
    assert.equal(r.comparisonsInFamily, d.gt2.m);
    near(r.critical, d.gt2.critical, 1e-7, name + ' gt2 critical');
    near(r.critical, d.gt2.critical_mvtnorm, 1e-3, name + ' gt2 critical (mvtnorm)');
    for (const p of d.pairs) {
      const c = pairOf(r, p.low, p.high);
      near(c.se, p.gt2_se, 1e-12, 'se'); near(c.statistic, p.gt2_t, 1e-12, 't');
      near(c.pAdjusted, p.gt2_p, p.gt2_p < 1e-9 ? 1e-4 : 1e-7, `${name} ${p.low}-${p.high} gt2 p`);
      near(c.ci[0], p.difference - d.gt2.critical * p.gt2_se, 1e-6, 'ci low'); near(c.ci[1], p.difference + d.gt2.critical * p.gt2_se, 1e-7, 'ci high');
      assert.equal(c.different, c.pAdjusted < 0.05);
      assert.equal(c.different, c.ci[0] > 0);
    }
    noBadNumbers(r);
  }
});

test('studentised maximum modulus tail against the R integral, 60 points', () => {
  for (const row of refs.smm) near(P.maximumModulusSf(row.c, row.m, row.df), row.sf, row.sf < 1e-6 ? 1e-5 : 1e-7, `smm c ${row.c} m ${row.m} df ${row.df}`);
});

test('rules that always hold: order of groups, shift and scale', () => {
  const d = refs.datasets.unbalanced4, g = groupsOf(d);
  for (const method of NAMED_POSTHOC_METHODS) {
    const r = P.run(g, { method });
    const rev = P.run([...g].reverse(), { method });
    const moved = P.run(g.map(x => ({ name: x.name, values: x.values.map(v => 3 * v + 100) })), { method });
    for (const c of r.comparisons) {
      const c2 = pairOf(rev, c.low, c.high), c3 = pairOf(moved, c.low, c.high);
      near(c2.pAdjusted, c.pAdjusted, 1e-9, 'reversed'); near(c3.pAdjusted, c.pAdjusted, 1e-8, 'shift and scale');
      near(c3.difference, 3 * c.difference, 1e-12, 'scaled difference');
      assert.equal(c2.different, c.different); assert.equal(c3.different, c.different);
    }
  }
});

test('two groups: every method gives the two-sample t test p', () => {
  const g = [{ name: 'a', values: [1, 2, 3, 4, 5] }, { name: 'b', values: [3, 4, 5, 6, 8] }];
  const t = (5.2 - 3) / Math.sqrt(((10 + 14.8) / 8) * (2 / 5)), p = 2 * dist.t_sf(t, 8);
  for (const method of NAMED_POSTHOC_METHODS) near(P.run(g, { method }).comparisons[0].pAdjusted, p, 1e-8, method);
});

test('warnings: SNK and Duncan do not control the family-wise error rate; unequal n', () => {
  const d5 = groupsOf(refs.datasets.balanced5), d3 = groupsOf(refs.datasets.balanced3), du = groupsOf(refs.datasets.unbalanced4);
  assert.ok(P.run(d5, { method: 'snk' }).warnings.includes('no_familywise_error_control_beyond_three_groups'));
  assert.ok(!P.run(d3, { method: 'snk' }).warnings.includes('no_familywise_error_control_beyond_three_groups'));
  assert.ok(P.run(d5, { method: 'duncan' }).warnings.includes('no_familywise_error_control'));
  assert.ok(P.run(d3, { method: 'duncan' }).warnings.includes('no_familywise_error_control'));
  assert.equal(P.run(d5, { method: 'duncan' }).controlsFamilywiseError, false);
  assert.equal(P.run(d5, { method: 'snk' }).controlsFamilywiseError, false);
  assert.equal(P.run(d3, { method: 'snk' }).controlsFamilywiseError, true);
  assert.equal(P.run(d5, { method: 'regwq' }).controlsFamilywiseError, true);
  assert.equal(P.run(d5, { method: 'gt2' }).controlsFamilywiseError, true);
  for (const method of ['snk', 'duncan', 'regwq']) assert.ok(P.run(du, { method }).warnings.includes('unequal_group_sizes_harmonic_mean_used_error_rate_approximate'));
  assert.ok(!P.run(du, { method: 'gt2' }).warnings.includes('unequal_group_sizes_harmonic_mean_used_error_rate_approximate'));
  assert.deepEqual(P.run(d5, { method: 'regwq' }).warnings, ['assumes_each_value_is_a_separate_unit']);
});

test('bad input is refused, never thrown, never NaN', () => {
  const ok = [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3, 5] }, { name: 'c', values: [4, 6, 7] }];
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'named_posthoc'); assert.equal(r.reason, reason); noBadNumbers(r); };
  refused(P.run(ok, { method: 'tukey_b' }), 'unknown_method');
  refused(P.run(ok, {}), 'unknown_method');
  refused(P.run(ok), 'unknown_method');
  refused(P.run(null, { method: 'snk' }), 'groups_not_a_list');
  refused(P.run([ok[0]], { method: 'snk' }), 'too_few_groups');
  refused(P.run([ok[0], { name: 'b', values: [] }, ok[2]], { method: 'snk' }), 'a_group_is_empty');
  refused(P.run([ok[0], { name: 'b', values: [1, 'x', 3] }, ok[2]], { method: 'snk' }), 'values_not_numbers');
  refused(P.run([ok[0], { name: 'b', values: [1, null, 3] }, ok[2]], { method: 'gt2' }), 'values_not_numbers');
  refused(P.run([ok[0], { name: 'b', values: [1, NaN, 3] }, ok[2]], { method: 'gt2' }), 'values_not_numbers');
  refused(P.run([ok[0], { name: 'b', values: [1, Infinity, 3] }, ok[2]], { method: 'regwq' }), 'values_not_numbers');
  refused(P.run([ok[0], { name: 'b', values: '123' }, ok[2]], { method: 'regwq' }), 'values_not_numbers');
  refused(P.run([{ name: 'a', values: [1] }, { name: 'b', values: [2] }, { name: 'c', values: [3] }], { method: 'snk' }), 'too_few_values');
  refused(P.run([{ name: 'a', values: [1, 1] }, { name: 'b', values: [2, 2] }, { name: 'c', values: [3, 3] }], { method: 'duncan' }), 'no_spread_within_groups');
  refused(P.run([{ name: 'a', values: [1, 2] }, { name: 'a', values: [2, 3] }], { method: 'snk' }), 'group_names_repeat');
  for (const alpha of [0, 1, -0.1, 'x', NaN]) refused(P.run(ok, { method: 'snk', alpha }), 'bad_alpha');
  const many = Array.from({ length: 21 }, (_, i) => ({ name: 'g' + i, values: [i, i + 1, i + 3] }));
  refused(P.run(many, { method: 'gt2' }), 'too_many_groups');
  for (const junk of [undefined, 5, 'abc', [1, 2, 3], [null, null]]) { const r = P.run(junk, { method: 'snk' }); assert.equal(r.ok, false); }
});

test('experimental units: several values per unit are refused; one value per unit gives n = units', () => {
  // larvae inside cages: 4 cages per diet, 3 larvae each. The cage is the unit.
  const cages = (base) => [base, base + 1.1, base + 0.4, base + 2.0];
  const diets = ['d1', 'd2', 'd3'].map((name, di) => {
    const values = [], units = [];
    cages(10 + 2 * di).forEach((m, ci) => { for (const e of [-0.3, 0, 0.3]) { values.push(m + e); units.push(`${name}-cage${ci}`); } });
    return { name, values, units };
  });
  for (const method of NAMED_POSTHOC_METHODS) {
    const r = P.run(diets, { method });
    assert.deepEqual(r, { ok: false, analysis: 'named_posthoc', reason: 'several_values_per_unit_values_are_not_independent', group: 'd1', values: 12, units: 4 });
  }
  const perCage = ['d1', 'd2', 'd3'].map((name, di) => ({ name, values: cages(10 + 2 * di), units: [0, 1, 2, 3].map(c => `${name}-cage${c}`) }));
  const r = P.run(perCage, { method: 'regwq' });
  assert.equal(r.ok, true); assert.equal(r.df, 9); r.groups.forEach(g => assert.equal(g.n, 4));
  assert.equal(P.run([{ ...perCage[0], units: ['x'] }, perCage[1], perCage[2]], { method: 'snk' }).reason, 'unit_list_must_match_the_values');
  // the same cage named in two diets is not a between-cage comparison
  const shared = perCage.map(g => ({ ...g, units: [0, 1, 2, 3].map(c => 'cage' + c) }));
  assert.equal(P.run(shared, { method: 'snk' }).reason, 'a_unit_is_in_more_than_one_group');
  assert.ok(P.run(perCage.map(({ name, values }) => ({ name, values })), { method: 'snk' }).warnings.includes('assumes_each_value_is_a_separate_unit'));
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/b/REVIEW-5.22.md) ----
test('review 1: with unequal group sizes a step-down test does not claim family-wise error control', () => {
  const du = groupsOf(refs.datasets.unbalanced4);
  for (const method of ['regwq', 'snk', 'duncan']) assert.equal(P.run(du, { method }).controlsFamilywiseError, false, method);
  assert.equal(P.run(du, { method: 'gt2' }).controlsFamilywiseError, true);
  const three = [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3, 5, 4] }, { name: 'c', values: [4, 6, 7] }];
  assert.equal(P.run(three, { method: 'snk' }).controlsFamilywiseError, false);
  assert.equal(P.run(three.slice(0, 2), { method: 'duncan' }).controlsFamilywiseError, false);
});

test('review 2: the adjusted p does not depend on alpha, and the decision flips either side of it', () => {
  const g = [0, 1, 1.5, 2.0207, 6].map((m, i) => ({ name: 'g' + (i + 1), values: [m - 1, m, m + 1] }));
  for (const method of ['regwq', 'snk', 'duncan']) {
    const ps = [0.01, 0.05, 0.125, 0.2].map(alpha => pairOf(P.run(g, { method, alpha }), 'g1', 'g4').pAdjusted);
    for (const p of ps) near(p, ps[0], 1e-12, method + ' p at another alpha');
    const p = ps[0];
    assert.equal(pairOf(P.run(g, { method, alpha: p * 1.001 }), 'g1', 'g4').different, true, method + ' just above');
    assert.equal(pairOf(P.run(g, { method, alpha: p * 0.999 }), 'g1', 'g4').different, false, method + ' just below');
  }
  near(pairOf(P.run(g, { method: 'regwq' }), 'g1', 'g4').pAdjusted, 0.125180, 2e-5, 'the reviewer\'s value');
});

test('review 6: adjusted p against R for every pair and method; decisions from the reference critical values at three alphas', () => {
  for (const [name, d] of sets) {
    for (const method of ['snk', 'duncan', 'regwq']) {
      const r = P.run(groupsOf(d), { method });
      for (const p of d.pairs) {
        const want = p['p_adjusted_' + method], got = pairOf(r, p.low, p.high).pAdjusted;
        if (Math.abs(got - want) > 1e-11) near(got, want, 1e-6, `${name} ${method} ${p.low}-${p.high} adjusted p`); // R's ptukey limits the far tail, as above
      }
      const tables = [[0.05, [].concat(d.base_r[method + '_q_precise'])], ...Object.values(d.other_alpha).map(o => [o.alpha, [].concat(o[method])])];
      for (const [alpha, crit] of tables) {
        const ra = P.run(groupsOf(d), { method, alpha });
        ra.spans.forEach((s, i) => near(s.critical, crit[i], 1e-7, `${name} ${method} alpha ${alpha} span ${s.span}`));
        const idx = Object.fromEntries(ra.order.map((n, i) => [n, i]));
        const q = {}; for (const p of d.pairs) q[idx[p.low] + ',' + idx[p.high]] = p.q;
        for (const p of d.pairs) {
          const i = idx[p.low], j = idx[p.high];
          let all = true, edge = false;
          for (let a = 0; a <= i; a++) for (let b = j; b < ra.order.length; b++) {
            const c = crit[b - a + 1 - 2], stat = q[a + ',' + b];
            if (Math.abs(stat - c) < 1e-6 * c) edge = true;
            if (!(stat >= c)) all = false;
          }
          if (!edge) assert.equal(pairOf(ra, p.low, p.high).different, all, `${name} ${method} alpha ${alpha} ${p.low}-${p.high}`);
        }
      }
    }
  }
});

test('review 3, 4, 5: units for some groups only; unit names; odd names and values', () => {
  const g = [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3, 5] }, { name: 'c', values: [4, 6, 7] }];
  const some = P.run([{ ...g[0], units: ['a1', 'a2', 'a3'] }, g[1], g[2]], { method: 'gt2' });
  assert.ok(some.warnings.includes('assumes_each_value_is_a_separate_unit'));
  assert.equal(P.run([{ ...g[0], units: [1, 2, 3] }, { ...g[1], units: ['1', '5', '6'] }, g[2]], { method: 'snk' }).reason, 'a_unit_is_in_more_than_one_group');
  assert.equal(P.run([{ ...g[0], units: ['x', 'x ', 'y'] }, g[1], g[2]], { method: 'snk' }).reason, 'several_values_per_unit_values_are_not_independent');
  assert.equal(P.run([{ ...g[0], units: [{ id: 1 }, { id: 2 }, { id: 3 }] }, g[1], g[2]], { method: 'snk' }).reason, 'bad_unit_list');
  assert.equal(P.run([{ ...g[0], units: [' ', 'b', 'c'] }, g[1], g[2]], { method: 'snk' }).reason, 'missing_values');
  const thrower = { toString() { throw new Error('no'); } };
  assert.equal(P.run([{ name: thrower, values: [1, 2, 3] }, g[1], g[2]], { method: 'snk' }).reason, 'bad_group_name');
  assert.equal(P.run([{ name: Object.create(null), values: [1, 2, 3] }, g[1], g[2]], { method: 'snk' }).reason, 'bad_group_name');
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(P.run([{ name: 'a', values: [1, , 3] }, g[1], g[2]], { method: 'snk' }).reason, 'values_not_numbers');
  // very small and very large values: the same p as the plain data
  const plain = P.run(g, { method: 'regwq' });
  // a spread too small to be written as a number is refused under its own name, not as "no spread"
  assert.equal(P.run(g.map(x => ({ name: x.name, values: x.values.map(v => v * 1e-170) })), { method: 'regwq' }).reason, 'spread_too_small_to_represent');
  for (const scale of [1e-150, 1e150]) {
    const r = P.run(g.map(x => ({ name: x.name, values: x.values.map(v => v * scale) })), { method: 'regwq' });
    assert.equal(r.ok, true, 'scale ' + scale); noBadNumbers(r);
    r.comparisons.forEach((c, i) => near(c.pAdjusted, plain.comparisons[i].pAdjusted, 1e-9, 'scale ' + scale));
    assert.ok(r.mse > 0);
  }
});

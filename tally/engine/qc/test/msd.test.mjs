// MSD comparison of dissolution profiles (Tsong et al. 1996), msd.mjs. References: refs-msd.json from make_refs_msd.R
// (R 4.3.3 base: cov, solve, qf, pf; synthetic profiles from fixed seeds) and, in the same file, disprofas 0.2.1
// mimcr() on the equal-size cases (a second tool; it refuses unequal group sizes). Tolerance 1e-10 relative.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';
import { dissolution } from '../dissolution.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-msd.json', import.meta.url), 'utf8'));
const qc = createQc({ dist: await load() });
const near = (got, want, label, rel = 1e-10) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-13 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const nearAll = (got, want, label) => { assert.equal(got.length, want.length, label); got.forEach((v, i) => (Array.isArray(v) ? nearAll(v, want[i], `${label}[${i}]`) : near(v, want[i], `${label}[${i}]`))); };

test('MSD, limit, region, decision and Hotelling test against base R (six seeded cases)', () => {
  for (const [name, c] of Object.entries(refs.cases)) {
    const m = qc.msd(c.ref, c.test, { maxDiff: c.maxDiff, confidence: c.confidence });
    assert.equal(m.status, 'done', name);
    nearAll(m.meanRef, c.meanRef, `${name} meanRef`); nearAll(m.meanTest, c.meanTest, `${name} meanTest`);
    nearAll(m.pooledCov, c.pooledCov, `${name} pooledCov`);
    for (const k of ['msd', 'msdLimit', 'K', 'fCrit', 'lower', 'upper', 'hotellingT2', 'F', 'pValue']) near(m[k], c[k], `${name} ${k}`);
    nearAll(m.boundaryPoints.lower, c.boundLower, `${name} boundLower`); nearAll(m.boundaryPoints.upper, c.boundUpper, `${name} boundUpper`);
    assert.equal(m.similar, c.similar, `${name} similar`);
  }
  assert.equal(refs.cases.dissimilar.similar, false); assert.equal(refs.cases.similar.similar, true);
  assert.equal(refs.cases.similar.lower, 0); // origin inside the region
});

test('MSD against disprofas mimcr (Tsong procedure)', () => {
  const D = refs.disprofas;
  assert.ok(D && Object.keys(D.cases).length >= 4, 'disprofas numbers stored');
  assert.match(D.cases.unequal.error, /same number of rows/);
  for (const [name, d] of Object.entries(D.cases)) {
    if (d.error) continue;
    const c = refs.cases[name], m = qc.msd(c.ref, c.test, { maxDiff: c.maxDiff, confidence: c.confidence });
    near(m.msd, d.dm, `${name} dm`); near(m.msdLimit, d['Sim.Limit'], `${name} Sim.Limit`);
    near(m.upper, d['Obs.U'], `${name} Obs.U`); near(m.lowerTsong, d['Obs.L'], `${name} Obs.L`);
    near(m.fCrit, d['F.crit'], `${name} F.crit`); near(m.K, d.K, `${name} K`); near(m.hotellingT2, d.T2, `${name} T2`);
    near(m.pValue, d['p.F'], `${name} p.F`, 1e-9); // disprofas p from pf of its own F (rounding in the 12th digit)
    assert.deepEqual(m.df, [d.df1, d.df2], `${name} df`);
    assert.equal(m.similar, d.similar === 'Similar', `${name} decision`);
    nearAll(m.boundaryPoints.lower, d.ci.map(r => r[0]), `${name} CI lower`); nearAll(m.boundaryPoints.upper, d.ci.map(r => r[1]), `${name} CI upper`);
  }
});

test('MSD refusals and input checks', () => {
  const row = [20, 40, 60, 75, 85];
  const jit = (n, s) => Array.from({ length: n }, (_, i) => row.map((v, j) => v + ((i * 7 + j * 3 + s) % 5) - 2 + 0.1 * i * j));
  // too few units: 3 + 3 units, 5 points: nR + nT - p - 1 = 0
  const few = qc.msd(jit(3, 0), jit(3, 1));
  assert.equal(few.status, 'refused'); assert.equal(few.reason, 'too_few_units'); assert.equal(few.needed, 7); assert.equal(few.neededEach, 2);
  assert.equal(qc.msd(jit(1, 0), jit(12, 1)).reason, 'too_few_units');
  // singular: point 5 is a copy of point 4 in every unit; constant point
  const dup = m => m.map(r => [...r.slice(0, 4), r[3]]);
  assert.equal(qc.msd(dup(jit(12, 0)), dup(jit(12, 1))).reason, 'singular_covariance');
  const flat = m => m.map(r => [...r.slice(0, 4), 85]);
  assert.equal(qc.msd(flat(jit(12, 0)), flat(jit(12, 1))).reason, 'singular_covariance');
  // linear combination: point 5 = point 1 + point 2
  const lin = m => m.map(r => [...r.slice(0, 4), r[0] + r[1]]);
  assert.equal(qc.msd(lin(jit(12, 0)), lin(jit(12, 1))).reason, 'singular_covariance');
  assert.equal(qc.msd(jit(12, 0), jit(12, 1)).status, 'done');
  assert.equal(qc.msd([[1, 2]], [[1, 2, 3]]).error, 'units_invalid');
  assert.equal(qc.msd(jit(12, 0), jit(12, 1), { maxDiff: [10, 10] }).error, 'max_diff_invalid');
  assert.equal(qc.msd(jit(12, 0), jit(12, 1), { confidence: 1 }).error, 'confidence_invalid');
  // identical profiles: DM 0, boundary points null, similar
  const same = qc.msd(jit(12, 0), jit(12, 0));
  assert.equal(same.msd, 0); assert.equal(same.boundaryPoints, null); assert.equal(same.lower, 0); assert.equal(same.similar, true);
});

test('MSD wired to the dissolution hook, on the points f2 uses', () => {
  const c = refs.cases.similar;
  const d = qc.dissolution(c.ref, c.test);
  assert.equal(d.msd.status, 'done'); near(d.msd.msd, c.msd, 'hook msd');
  const t = qc.dissolution(c.ref, c.test, { truncateAt85: true, msd: { maxDiff: 15 } });
  assert.equal(t.msd.points, t.pointsUsed); assert.deepEqual(t.msd.maxDiff, Array(t.pointsUsed).fill(15));
  // truncation at 85 %: points 4 and 5 raised above 85, so f2 and MSD use points 1 to 4 only
  const big = m => m.map(r => [...r.slice(0, 3), r[3] + 20, r[4] + 20]);
  const h = qc.dissolution(big(c.ref), big(c.test), { truncateAt85: true });
  assert.equal(h.pointsUsed, 4); assert.equal(h.msd.points, 4);
  const four = m => big(m).map(r => r.slice(0, 4));
  near(h.msd.msd, qc.msd(four(c.ref), four(c.test)).msd, 'truncated msd', 1e-14);
  assert.deepEqual(dissolution(c.ref, c.test).msd, { status: 'not_computed' });
});

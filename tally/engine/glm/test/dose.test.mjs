// glm/dose.mjs (quantal LDp) against MASS::dose.p, own R Fieller and R glm.fit profile refits
// (test/dose-refs.json, made by test/make-dose-refs.R, R 4.3.3, MASS) and the stored case
// G3.budworm.ld50.1 (refs-rules-2.json: SciPy profile, R uniroot, stats4::mle confint).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../glm.mjs';
import { createDose, STATE } from '../dose.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const dose = createDose({ glm: createGlm({ la, dist }), dist });
const refs = JSON.parse(readFileSync(here('./dose-refs.json'), 'utf8')).cases;
const bw = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-rules-2.json'), 'utf8')).cases['G3.budworm.ld50.1'];
const rel = (got, ref) => Math.abs(got - ref) / Math.abs(ref);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
const data = { x: bw.input.map(r => Math.log2(r.dose)), dead: bw.input.map(r => r.dead), n: bw.input.map(r => r.n), group: bw.input.map(r => r.sex) };

for (const [id, r] of Object.entries(refs)) test(`dose.ld ${id}: slope, LDp, delta SE (MASS dose.p), Fieller and profile limits (R refits)`, () => {
  const d = dose.ld({ ...data, link: r.link, p: r.p });
  assert.equal(d.ok, true, d.reason);
  close(d.slope.estimate, r.slope, 1e-8, 'slope'); close(d.slope.se, r['slope.se'], 1e-6, 'slope se'); close(d.deviance, r.deviance, 1e-8, 'deviance');
  for (const g of d.groups) {
    const e = r[g.group];
    close(g.estimate, e.estimate, 1e-8, `${g.group} LD${r.p}`); close(g.se, e.se, 1e-6, `${g.group} se`);
    for (const k of ['lo', 'hi']) {
      assert.equal(g.fieller[k].state, STATE.VALUE); assert.equal(g.profile[k].state, STATE.VALUE);
      close(g.fieller[k].value, e['fieller.' + k], 1e-6, `${g.group} Fieller ${k}`);
      close(g.profile[k].value, e['profile.' + k], 1e-8, `${g.group} profile ${k}`);
    }
  }
});

test('dose.ld G3.budworm.ld50.1 (stored case): LD50 per sex on log2 and dose scales, profile limits (1e-8) and stats4 mle (2e-4)', () => {
  const d = dose.ld({ ...data, logBase: 2 }), R = bw.r;
  for (const g of d.groups) {
    const s = g.group;
    close(g.estimate, R[`ld50.${s}.log2`], 1e-8, `${s} LD50 log2`); close(g.se, R[`ld50.${s}.log2.dosep.se`], 1e-6, `${s} se`);
    close(g.profile.lo.value, R[`ld50.${s}.log2.lo`], 1e-8, `${s} lo`); close(g.profile.hi.value, R[`ld50.${s}.log2.hi`], 1e-8, `${s} hi`);
    close(g.profile.lo.value, R[`mle.ld50.${s}.log2.lo`], 2e-4, `${s} lo (stats4)`); close(g.profile.hi.value, R[`mle.ld50.${s}.log2.hi`], 2e-4, `${s} hi (stats4)`);
    close(g.dose.estimate, R[`ld50.${s}.dose`], 1e-8, `${s} LD50 dose`);
    close(g.dose.profile.lo.value, R[`ld50.${s}.dose.lo`], 1e-8, `${s} dose lo`); close(g.dose.profile.hi.value, R[`ld50.${s}.dose.hi`], 1e-8, `${s} dose hi`);
    close(g.wald.lo, bw.python[`ld50.${s}.delta.log2.lo`], 1e-6, `${s} delta lo`); close(g.wald.hi, bw.python[`ld50.${s}.delta.log2.hi`], 1e-6, `${s} delta hi`);
  }
});

test('dose.ld: one group (no group column) equals that group fitted alone', () => {
  const m = bw.input.map((r, i) => i).filter(i => data.group[i] === 'M');
  const one = dose.ld({ x: m.map(i => data.x[i]), dead: m.map(i => data.dead[i]), n: m.map(i => data.n[i]) });
  const two = dose.ld({ x: m.map(i => data.x[i]), dead: m.map(i => data.dead[i]), n: m.map(i => data.n[i]), group: m.map(() => 'M') });
  assert.equal(one.ok, true, one.reason);
  close(one.groups[0].estimate, two.groups[0].estimate, 1e-10, 'estimate');
  close(one.groups[0].profile.hi.value, two.groups[0].profile.hi.value, 1e-9, 'profile hi');
});

test('dose.ld: a flat slope gives open Fieller limits and an open or missing profile side', () => {
  const d = dose.ld({ x: [0, 1, 2, 3, 4], dead: [5, 6, 5, 6, 5], n: [10, 10, 10, 10, 10] });
  assert.equal(d.ok, true, d.reason);
  assert.equal(d.groups[0].fieller.lo.state, STATE.OPEN); assert.equal(d.groups[0].fieller.hi.state, STATE.OPEN);
  assert.ok([d.groups[0].profile.lo.state, d.groups[0].profile.hi.state].includes(STATE.OPEN));
});

test('dose.ld: refusals and p as text', () => {
  assert.equal(dose.ld({ ...data, link: 'cauchit' }).reason, 'unknown-link');
  for (const p of [0, 100, NaN]) assert.equal(dose.ld({ ...data, p }).reason, 'bad-p');
  assert.equal(dose.ld({ ...data, level: 1 }).reason, 'bad-level');
  assert.equal(dose.ld({ ...data, dead: data.dead.map((v, i) => (i ? v : 99)) }).reason, 'bad-data');
  assert.equal(dose.ld({ ...data, x: data.x.slice(1) }).reason, 'bad-data');
  assert.equal(dose.ld({ ...data, logBase: 1 }).reason, 'bad-log-base');
  for (const p of ['50', [50], { valueOf: () => 50 }]) assert.throws(() => dose.ld({ ...data, p }), TypeError);
  assert.throws(() => dose.ld(null), TypeError);
});

test('dose.ld review fixes: logBase < 1 keeps lo below hi on the dose scale; labels 1 and "1" are not merged; glm warnings pass through', () => {
  const sm = { x: [0, 1, 2, 3, 4], dead: [1, 3, 5, 7, 9], n: [10, 10, 10, 10, 10] };
  const d = dose.ld({ ...sm, logBase: 0.5 }).groups[0];
  for (const k of ['profile', 'fieller']) assert.ok(d.dose[k].lo.value < d.dose[k].hi.value, k);
  assert.ok(d.dose.wald.lo < d.dose.wald.hi);
  close(d.dose.profile.lo.value, 0.5 ** d.profile.hi.value, 1e-12, 'lo = base^hi');
  assert.equal(dose.ld({ x: [0, 1, 2, 3, 0, 1, 2, 3], dead: [1, 3, 5, 7, 2, 4, 6, 8], n: Array(8).fill(10), group: [1, 1, 1, 1, '1', '1', '1', '1'] }).reason, 'bad-data');
  assert.ok(dose.ld({ ...sm, dead: [1.5, 3, 5, 7, 9] }).warnings.includes('non-integer-response'));
});

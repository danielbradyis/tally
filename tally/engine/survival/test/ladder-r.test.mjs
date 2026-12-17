// Cox fallback ladder (NOTES-COX-2.md "Firth fallback"; QUESTIONS.md 19 November "rung after Firth") against
// R 4.3.3, survival 3.5.8 and coxphf 1.13.4: rung 2 is Firth with Breslow ties (coxphf, pl = TRUE); rung 3, when
// Firth is refused, is the score test at beta = 0 (coxph(control = coxph.control(iter.max = 0))$score), or with
// a cluster role the robust score test ($rscore). Reference numbers: test/ladder-r.json, made by test/ladder-r.R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('ladder-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (label, got, want, rel, abs = 1e-12) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, `${label}: ${g.length} values, R has ${w.length}`);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= abs + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, R ${w[i]}`));
};
const col = (k) => R.data.map((r) => r[k]);
const base = { time: col('time'), event: col('event') }, g = col('g'), x = col('x');

test('ladder: ordinary data stay on the planned model', () => {
  const ok = sv.coxLadder({ ...base, x: { x } });
  assert.equal(ok.rung, 'planned'); assert.equal(ok.steps.length, 0);
  assert.deepEqual(ok.fit.coefficients, sv.cox({ ...base, x: { x } }).coefficients);
});

test('ladder rung 2: monotone likelihood goes to Firth with Breslow ties (coxphf), tiesChanged only with tied deaths', () => {
  const tied = sv.coxLadder({ ...base, x: { g } }), F = R.firthTied;
  assert.equal(tied.rung, 'firth'); assert.equal(tied.fit.ties, 'breslow'); assert.equal(tied.tiesChanged, true);
  assert.deepEqual(tied.steps.map((s) => [s.rung, s.reason]), [['planned', 'monotone-likelihood']]);
  near('coef', tied.fit.coefficients, F.coef, 1e-8); near('var', tied.fit.se.map((s) => s * s), F.var, 1e-7);
  near('lower', tied.fit.lower, F.lower, 1e-7); near('upper', tied.fit.upper, F.upper, 1e-7); near('p', tied.fit.p, F.p, 1e-6);
  const untied = sv.coxLadder({ time: col('tc'), event: base.event, x: { g } });
  assert.equal(untied.rung, 'firth'); assert.equal(untied.tiesChanged, false);
  near('untied coef', untied.fit.coefficients, R.firthUntied.coef, 1e-8); near('untied p', untied.fit.p, R.firthUntied.p, 1e-6);
  const br = sv.coxLadder({ ...base, x: { g } }, { ties: 'breslow' });
  assert.equal(br.tiesChanged, false);
  const two = sv.coxLadder({ ...base, x: { g, x } });
  assert.equal(two.rung, 'firth');
  near('2 cols coef', two.fit.coefficients, R.firth2.coef, 1e-8); near('2 cols p', two.fit.p, R.firth2.p, 1e-6);
  near('2 cols limits', [two.fit.lower, two.fit.upper], [R.firth2.lower, R.firth2.upper], 1e-7);
});

for (const ties of ['efron', 'breslow']) {
  test(`ladder rung 3 (${ties}): Firth refused, the score test at 0 matches coxph score and rscore (init 0)`, () => {
    const r = R[ties];
    const cases = [
      ['strata', { ...base, strata: col('st'), x: { g } }, {}, 'score-at-zero'],
      ['weights', { ...base, weights: col('w'), x: { g } }, {}, 'score-at-zero'],
      ['offset', { ...base, offset: col('off'), x: { g } }, {}, 'score-at-zero'],
      ['strata2', { ...base, strata: col('st'), x: { g, x } }, {}, 'score-at-zero'],
      ['cluster', { ...base, cluster: col('cl'), x: { g } }, {}, 'robust-score-at-zero'],
      ['weightsCluster', { ...base, weights: col('w'), cluster: col('cl'), x: { g, x } }, {}, 'robust-score-at-zero'],
    ];
    for (const [k, data, , method] of cases) {
      const L = sv.coxLadder(data, { ties });
      assert.equal(L.rung, 'score-test', k); assert.equal(L.fit, null); assert.equal(L.effect, null);
      assert.deepEqual(L.steps.map((s) => s.reason), ['monotone-likelihood', 'firth-not-available'], k);
      assert.equal(L.test.method, method, k); assert.equal(L.test.ties, ties);
      assert.equal(L.test.joint, Object.keys(data.x).length > 1, k);
      near(`${k} statistic`, L.test.statistic, r[k].statistic, 1e-9); near(`${k} p`, L.test.p, r[k].p, 1e-8);
      assert.equal(L.test.direction[0], -1, `${k}: group 1 has no deaths, so its score is negative`);
    }
    // rung 3 on its own (no fit) also on data where the plain model is fine
    near('plain score', sv.scoreTest({ ...base, x: { g, x } }, { ties }).statistic, r.plain.statistic, 1e-9);
  });
}

test('ladder rung 3: robust (each row its own cluster) is a cluster role, so Firth is refused', () => {
  const L = sv.coxLadder({ ...base, x: { g } }, { robust: true });
  assert.equal(L.rung, 'score-test'); assert.equal(L.test.method, 'robust-score-at-zero'); assert.equal(L.test.G, base.time.length);
});

test('ladder: stated refusals end it (fewer than 5 clusters, data refusals)', () => {
  const few = sv.coxLadder({ ...base, cluster: base.time.map((_, i) => i % 3), x: { g } });
  assert.equal(few.ok, false); assert.equal(few.reason, 'too-few-clusters'); assert.equal(few.steps.at(-1).rung, 'score-test');
  const none = sv.coxLadder({ ...base, event: base.event.map(() => 0), x: { g } });
  assert.equal(none.ok, false); assert.equal(none.reason, 'no-events'); assert.equal(none.steps.length, 0);
  const lost = sv.coxLadder({ ...base, x: { g, g2: g } });
  assert.equal(lost.ok, false); assert.equal(lost.reason, 'rank-lost');
});

test('cox: monotone likelihood names Firth as the alternative only when Firth is available, else the score test', () => {
  assert.equal(sv.cox({ ...base, x: { g } }).alternative, 'firth');
  for (const extra of [{ strata: col('st') }, { weights: col('w') }, { offset: col('off') }, { cluster: col('cl') }]) {
    const f = sv.cox({ ...base, ...extra, x: { g } });
    assert.equal(f.reason, 'monotone-likelihood'); assert.equal(f.alternative, 'score-test', Object.keys(extra)[0]);
  }
});

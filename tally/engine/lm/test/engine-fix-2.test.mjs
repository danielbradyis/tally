// Faults confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (rows 12 and 23).
// Reference numbers: R 4.3.3, emmeans 1.10.0 (checks/m-ancova-levels.R, checks/m-emm-scheffe-rank.R; the rank 3 line
// is summary(contrast(em, list(c1 = c(1, -1, 0, 0))), adjust = "scheffe", infer = TRUE, scheffe.rank = 3)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { createWrappers } from '../wrappers.mjs';

const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const dist = await loadDist(), mvt = await loadMvt();
const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);

test('row 12: ancova adjusted means carry their group labels', () => {
  const d = { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'], x: [1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6], y: [2.1, 2.9, 4.2, 5.1, 4.0, 5.2, 5.9, 7.1, 6.1, 6.8, 8.2, 9.0] };
  const r = createWrappers({ la, dist }).ancova(d, { group: 'g', covariate: 'x' });
  assert.deepEqual(r.adjustedMeans.map(m => m.level), ['a', 'b', 'c']);
  [4.588333, 5.550000, 6.511667].forEach((v, i) => near(r.adjustedMeans[i].estimate, v, 1e-6, 'estimate ' + i));
  [0.084955, 0.075485, 0.084955].forEach((v, i) => near(r.adjustedMeans[i].se, v, 1e-6, 'se ' + i));
});

test('row 23: Scheffe keeps rank k - 1 by default (Scheffe 1953; emmeans scheffe.rank = 3) and says so; scheffeRank 1 is emmeans\' default for one contrast', () => {
  const d = { g: ['1', '1', '1', '2', '2', '2', '3', '3', '3', '4', '4', '4'], y: [1, 2, 3, 2, 4, 6, 5, 5, 8, 9, 7, 8] };
  const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt });
  const em = emm.emmeans(lm.fit({ response: 'y', terms: ['g'] }, d), 'g');
  const res = emm.contrast(em, { c1: [1, -1, 0, 0] }, { adjust: 'scheffe' }), q = res.rows[0];
  assert.equal(q.scheffeRank, 3); assert.equal(res.scheffeRankFrom, 'all_contrasts_among_the_means');
  near(q.pAdjusted, 0.4872, 5e-5, 'p, rank 3'); near(q.lowerAdjusted, -6.27759423988, 1e-9, 'lower, rank 3'); near(q.upperAdjusted, 2.27759423988, 1e-9, 'upper, rank 3');
  const one = emm.contrast(em, { c1: [1, -1, 0, 0] }, { adjust: 'scheffe', scheffeRank: 1 }), q1 = one.rows[0];
  assert.equal(one.scheffeRankFrom, 'given');
  near(q1.pAdjusted, 0.1411, 5e-5, 'p, rank 1'); near(q1.lowerAdjusted, -4.82, 5e-3, 'lower, rank 1'); near(q1.upperAdjusted, 0.824, 5e-4, 'upper, rank 1');
});

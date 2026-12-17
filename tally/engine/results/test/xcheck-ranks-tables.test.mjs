// Cross-check: Hodges-Lehmann intervals with ties (results mannWhitney and paired wilcoxon, effect.ci) against
// R wilcox.test(conf.int = TRUE), and the CMH exact result (tables.mjs cmh, other.exact) against R
// mantelhaen.test(exact = TRUE). Numbers from xcheck_ranks_tables.R, stored in xcheck-ranks-tables.json.
// coin's exact interval is stored as information only: with ties the engine (as R) uses the asymptotic interval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';
import { load as loadPaired } from '../paired.mjs';
import { load as loadTables } from '../tables.mjs';

const REF = JSON.parse(readFileSync(new URL('./xcheck-ranks-tables.json', import.meta.url)));
const R = await load(), P = await loadPaired(), T = await loadTables();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const G = (a, b) => [{ name: 'A', values: a }, { name: 'B', values: b }];
const col = (yes, no) => [...Array(yes).fill('yes'), ...Array(no).fill('no')];

for (const c of REF.hl) {
  test(`Hodges-Lehmann with ties, ${c.id}: estimate and interval as R wilcox.test`, () => {
    const r = c.kind === 'mann_whitney' ? R.mannWhitney(G(c.a, c.b)) : P.wilcoxon(G(c.a, c.b));
    assert.ok(r.ok, r.reason);
    // R finds the estimate and both limits on this path with uniroot (tol about 1e-4); the engine returns the exact
    // median of the Walsh averages or differences and the exact jump points, so they agree to 2e-4 (as ranks/test/r_hl).
    near(r.effect.estimate, c.estimate, 2e-4, 'estimate');
    near(r.effect.ci[0], c.ci[0], 2e-4, 'lo'); near(r.effect.ci[1], c.ci[1], 2e-4, 'hi');
    near(r.effect.achievedLevel, c.achieved, 1e-12, 'achieved level');
  });
}

for (const c of REF.cmh) {
  test(`CMH exact, ${c.id}: P, conditional MLE and exact interval as R mantelhaen.test(exact = TRUE)`, () => {
    const strata = c.tables.map((t, i) => ({ key: 's' + i, groups: [{ name: 'control', values: col(t[1][0], t[1][1]) }, { name: 'treated', values: col(t[0][0], t[0][1]) }] }));
    const r = T.cmh(strata); assert.ok(r.ok, r.reason); const e = r.other.exact;
    near(e.p, c.p, 1e-8, 'p'); near(e.pDoubled, c.pDoubled, 1e-8, 'p doubled');
    // R solves with uniroot at its default tolerance (on the 1/OR scale for a large limit, so its relative error grows
    // with the limit: 1.2e-4 x OR): 2e-3 + 1.3e-4 x OR relative against R,
    // 1e-8 against the tight solution of the same conditional distribution written out in the script.
    const both = (got, want, tight, what) => (Number.isFinite(tight) && tight !== 0 ? (near(got, want, 2e-3 + 1.3e-4 * Math.abs(want), what + ' (R)'), near(got, tight, 1e-8, what + ' (tight)')) : assert.equal(got, tight, what));
    both(e.oddsRatio, c.oddsRatio, c.tight.oddsRatio, 'or');
    c.ci.forEach((v, i) => both(e.ci[i], v, c.tight.ci[i], 'ci' + i));
  });
}

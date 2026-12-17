// Job engine-fix-4: a collapsed deviance residual names how it is formed (documented difference from R's residuals.coxph(collapse =)).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const sv = createSurvival({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });

test('survival.mjs residuals: collapsed deviance says it is formed from the summed martingale and summed events', () => {
  const f = sv.cox({ time: [1, 2, 3, 4, 5, 6, 7, 8], event: [1, 0, 1, 1, 0, 1, 1, 0], x: { x: [0.5, 1.2, -0.3, 0.8, 1.9, -1.1, 0.2, 0.7] } });
  const id = [1, 1, 2, 2, 3, 3, 4, 4];
  const c = sv.residuals(f, { type: 'deviance', collapse: id });
  assert.equal(c.deviance, 'from_summed_martingale_and_events');
  assert.equal(sv.residuals(f, { type: 'martingale', collapse: id }).deviance, undefined);
});

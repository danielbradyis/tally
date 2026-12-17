// Job wiring-followups (5 Dec 2026), additive half restored by job allow-for (6 Dec 2026): the plans the question flow makes for the additive model run as chosen. The walk
// (tools/walk33/walk-tests.mjs, cases additive and cox3) found both refused by plan.js's check ("This trial version of Tally cannot run
// it yet"): the chooser's additive name was not one the family accepted, and the cox3 family refused the third factor, which the chooser
// passes as a block marked factor: true. Real blocking (something allowed for) is still refused by cox3.
// Run from tally/: node --test tests/wire-flow-plans.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
require(web('engine-adapter.js'));
const Reg = require(web('families/registry.js'));
for (const f of ['adjusted.js']) require(web('families/' + f));

/* the name of the walk's additive plan, as the chooser gave it (choice.js line 699) */
const FLOW = 'the additive model: the sides compared, allowing for sex, the repeat of the experiment and the start value (no interaction)';
test('additive: the chooser\'s names pass the name check; other words do not', () => {
  const F = Reg.of('additive');
  assert.equal(F.named('additive').includes(FLOW), true);
  assert.equal(F.named('additive').includes('The additive model: the sides compared, allowing for sex (no interaction)'), true);
  assert.equal(F.named('additive').includes('One value per cage, then the additive model: the sides compared, allowing for the start day (no interaction)'), true);
  assert.equal(F.named('additive').includes('on log values, the additive model: the sides compared, allowing for sex (no interaction)'), false);
  assert.equal(F.named('additive').includes('One rate per mouse (the slope of its readings over time), then the additive model: the sides compared, allowing for sex (no interaction)'), false);
  assert.equal(F.named('additive').includes('Welch\'s t test'), false);
  assert.deepEqual([...F.named('ancova')], []);
  const c = { id: 'additive', name: FLOW, k: 3, factors: 'one', start: true, blocks: [{ col: 'sex', label: 'sex', sex: true }, { col: 'runs', label: 'the repeat of the experiment' }] };
  assert.equal(F.plans(c, ['A', 'B', 'C']), true);
  assert.equal(F.plans(Object.assign({}, c, { summary: 'median' }), ['A', 'B', 'C']), false);
});


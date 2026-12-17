// One figure style (Daniel, 2 Dec 2026: raw/2026-12-02-daniel-paired-figure-standard-consistent-with-other-graphs-session_01UZiJVAZ31SkDs1S9pcysqa.txt;
// style A, 30 Nov: raw/2026-11-30-daniel-style-a-go-with-a-move-on-session_01UZiJVA5KdqLdxRYff1YWzc.txt). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES } from './load.mjs';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures;
F.make.preset = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');

// paired readings that sit close together: the case that used to switch the points to open rings
const before = [5.1, 5.3, 5.2, 5.4, 5.0, 5.2, 5.3, 5.1, 5.2, 5.3], after = before.map(v => v + 0.1);
const apart = [{ name: 'A', values: [10, 20, 30, 40, 50] }, { name: 'B', values: [60, 70, 80, 90, 100] }];

test('points are never open rings: crowded paired points are filled (see-through), like the two-group figure', () => {
  const paired = F.make({ graph: 'dots', key: { show: false }, comparisons: 'none', points: { spread: 'jitter' }, unitLines: true }, { yTitle: 'y', groups: [{ name: 'Before', values: before }, { name: 'After', values: after }] });
  const two = F.make({ graph: 'dots', key: { show: false }, comparisons: 'none' }, { yTitle: 'y', groups: apart });
  assert.ok(paired.ok && two.ok);
  for (const r of [paired, two]) assert.ok(!/<circle[^>]*fill="none"/.test(r.svg), 'no hollow circle');
  assert.ok(/<circle/.test(paired.svg) && /<circle/.test(two.svg));
});

test('style A defaults: axes 1.6 pt, and one blue for a plain plot (a shown key keeps a colour per group)', () => {
  const r = F.make({ graph: 'dots', key: { show: false }, comparisons: 'none' }, { yTitle: 'y', groups: apart });
  assert.ok(r.ok);
  assert.match(r.svg, /stroke-width="1\.6"/);
  assert.ok(/#0072b2/i.test(r.svg) && !/#d55e00/i.test(r.svg), 'one blue, no second colour');
  const k = F.make({ graph: 'dots', legend: { show: true }, comparisons: 'none' }, { yTitle: 'y', groups: apart });
  assert.ok(k.ok);
  assert.ok(/#d55e00/i.test(k.svg), 'with a legend each group has its own colour');
});

// The tester's results come from the statistics engine (results.js, engine-pack.mjs), 19 November 2026.
// 1. The packed script the page runs gives the same numbers as engine/results/index.mjs for every id, on the inputs the
//    engine's own test uses (test/engine-fixtures.mjs). Same V8 here, so they must be equal; the largest difference is printed.
// 2. On the tester's own stored datasets (fixtures/analyse-cases.json, one per test the tester can choose), the result
//    shown is the engine's, its numbers equal a direct index.mjs call on the same units, and its p is printed beside
//    analyse.js's (differences are findings for the statistics manager, not failures).
// Run from tally/: node --test tools/session-tester/test/engine-wiring.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { enginePack } from '../engine-pack.mjs';
import { load as loadEngine } from '../../../engine/results/index.mjs';
import { load, CASES } from './load.mjs';
import { smoke, leaves, sameNum, relDiff, plain } from './engine-fixtures.mjs';

const here = resolve(import.meta.dirname, '..'), tally = resolve(here, '..', '..');
const pack = enginePack(resolve(tally, 'engine'));
const SMOKE = await smoke();
const N = await loadEngine();
// compare every number of the Node result with the same path in the other; returns [bad paths, largest relative difference]
function compare(a, b) {
  const want = leaves(plain(b)), got = new Map(leaves(plain(a))); let worst = 0; const bad = [];
  for (const [k, v] of want) { const g = got.get(k); if (typeof v === 'number' && typeof g === 'number') worst = Math.max(worst, relDiff(g, v)); if (!sameNum(g, v) && g !== v) bad.push(`${k}: ${g} vs ${v}`); }
  return [bad, worst];
}

test('the packed engine the page runs equals index.mjs for every id on the engine test inputs', async () => {
  const ctx = { console, atob, WebAssembly, URL, TextDecoder, TextEncoder, setTimeout };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(resolve(tally, 'source/web/stats.js'), 'utf8'), ctx);
  vm.runInContext(pack, ctx);
  const P = await ctx.TallyEngine.ready;
  assert.deepEqual([...P.unavailable], []);
  let worst = 0, ids = 0;
  for (const [id, [input, options]] of Object.entries(SMOKE)) {
    assert.equal(typeof P[id], 'function', id + ' missing from the pack');
    const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
    const [bad, w] = compare(P[id](clone(input), clone(options)), N[id](clone(input), clone(options)));
    assert.deepEqual(bad, [], id); worst = Math.max(worst, w); ids++;
  }
  // `several` takes results, not data: each side's own welch and Mann-Whitney results on the welch input
  const fam = E => E.several([E.welch(...SMOKE.welch), E.mannwhitney(...SMOKE.mannwhitney)]);
  const [bad, w] = compare(fam(P), fam(N)); assert.deepEqual(bad, [], 'several'); worst = Math.max(worst, w); ids++;
  assert.deepEqual([...Object.keys(SMOKE), 'several'].sort(), [...N.ids].sort(), 'every engine id has an input');
  console.log(`pack against index.mjs: ${ids} ids, largest relative difference ${worst}`);
});

test('the result shown on the tester datasets is the engine result on the same units', async () => {
  const T = load();   // the tester sandbox (load.mjs); results.js reads TrialAnalyse from the global object
  const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
  vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
  const R = g.TrialResults; g.TallyEngineA = N;
  const stored = JSON.parse(readFileSync(resolve(here, 'test/fixtures/analyse-cases.json'), 'utf8')).cases;
  const rows = [];
  try {
    for (const [i, c] of CASES.entries()) {
      const ch = T.C.choose(c.facts), d = stored[i].dataset, sides = c.spec.sides;
      const old = T.A.run(d, sides, ch, c.f2), r = R.shown(JSON.parse(JSON.stringify(d)), sides, ch, c.f2);
      if (r.source !== 'engine') { rows.push([c.name, ch.id, 'not from the engine: ' + r.engineWhy]); continue; }
      const q = R.input(d, sides, ch, c.f2), direct = N[q.id](q.input, q.options);
      const [bad] = compare(r.engine, direct);
      assert.deepEqual(bad, [], c.name);
      let pOld = (old.lines.find(l => l[0] === 'p' || l[0] === 'p (exact, two-sided)') || [])[1];
      let pNew = r.engine.test && r.engine.test.p;
      if (q.id === 'twoway' || q.id === 'logtwoway') {   // two-way: the p of the first question's row of the table
        pNew = (r.engine.test.rows.find(x => x.term === 'factor') || {}).p;
        pOld = ((old.lines.find(l => /^side: F, df, p/.test(l[0])) || [])[1] || [])[2];
        assert.ok(Math.abs(pNew - pOld) <= 1e-9 * Math.max(1, pOld), `${c.name}: two-way p ${pNew} against analyse.js ${pOld}`);
      }
      rows.push([c.name, ch.id, r.engine.ok ? `engine p ${pNew}, analyse.js p ${pOld}` : 'engine refused: ' + r.engine.reason]);
      assert.ok(r.lines.length > 0, c.name);
    }
    // sex as the second question with each sex its own spread: the engine's twowayvar (engine wiring 3); its side
    // estimate equals analyse.js's by-sex model, the saturated 2 x 2 case of the same generalised least squares
    const k = CASES.findIndex(c => c.name === 'twoway'), chS = { ...T.C.choose(CASES[k].facts), sexSpread: true };
    const rS = R.shown(JSON.parse(JSON.stringify(stored[k].dataset)), CASES[k].spec.sides, chS, 'sex');
    assert.equal(rS.source, 'engine', rS.engineWhy); assert.equal(rS.engineId, 'twowayvar');
    const qS = R.input(stored[k].dataset, CASES[k].spec.sides, chS, 'sex');
    assert.equal(JSON.stringify(rS.engine), JSON.stringify(N.twowayvar(qS.input, qS.options)));
  } finally { delete g.TallyEngineA; }
  console.log(rows.map(x => x.join(' | ')).join('\n'));
  const engine = rows.filter(x => !/^not from/.test(x[2])).length;
  console.log(`tester datasets: ${engine} of ${rows.length} shown from the engine`);
  assert.ok(engine >= rows.length - 6, 'too many tester datasets fall back to analyse.js');
});

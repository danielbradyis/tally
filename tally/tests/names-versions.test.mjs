// The version of Tally and of the engine each have one source: package.json. The report names them (and the reference tool when known).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { ENGINE_VERSION } from '../engine/results/index.mjs';
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
test('Tally and engine versions equal package.json', () => {
  const ctx = vm.createContext({}); vm.runInContext(fs.readFileSync(new URL('../source/web/stats.js', import.meta.url), 'utf8'), ctx);
  assert.equal(ctx.Stats ? ctx.Stats.VERSION : vm.runInContext('(typeof Stats!=="undefined"?Stats:globalThis.Stats).VERSION', ctx), pkg.version);
  assert.equal(ENGINE_VERSION, pkg.version);
});

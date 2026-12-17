// refs-now (28 Nov 2026): every reference case written by hand (cases-by-hand/<id>.json) is run here: the engine function the
// case names is called with the stored data and each number is compared with the outside tool's stored answer (R, SciPy,
// statsmodels or a cited published example) at the case's own tolerance. The scripts that made the answers are in
// cases-by-hand/make/ (run for numbers only; nothing of them ships). The per-test report tool reads the same files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { check, within } from '../case-format.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../../..'), DIR = join(HERE, '../cases-by-hand');
const dotted = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const files = readdirSync(DIR).filter(f => /^\d+\.\d+\.json$/.test(f)).sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b, 'en', { numeric: true }));

test('there are hand-written reference cases to run', () => { assert.ok(files.length > 0); });

for (const f of files) {
  const file = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  test(`${f}: the file is sound, names a tool that is not Tally, and every case calls the engine`, () => {
    assert.deepEqual(check(file), []);
    assert.equal(file.statistic.id + '.json', f);
    for (const c of file.cases) {
      assert.equal(c.obtain.by, 'engine-call', c.id);
      assert.notEqual(c.reference.kind, 'independent code', `${c.id}: a hand-written case must come from a library or a published source`);
      assert.notEqual(c.reference.version, 'not recorded', c.id);
    }
  });
  for (const c of file.cases) {
    test(`${file.statistic.id} ${c.id}: ${c.method} against ${c.reference.tool}`, async () => {
      const mod = await import(pathToFileURL(join(ROOT, c.obtain.module)).href);
      const api = c.obtain.load ? await mod.load() : mod;
      const result = await api[c.obtain.fn](...c.obtain.args);
      for (const e of c.expected) {
        const got = dotted(result, c.obtain.read[e.name]);
        assert.equal(within(got, e.value, e.tolerance), true, `${e.name}: Tally ${got}, ${c.reference.tool} ${e.value}, tolerance ${JSON.stringify(e.tolerance)}`);
      }
    });
  }
}

// refs-wire (29 Nov 2026): inputs the engine must refuse (cases-by-hand/refusals/<id>.json). No number is compared: the
// stored call must return ok false, or (Emmi's dispersion) computable false, or throw a message matching engine.throws. `source.says` is what the outside
// tool did with the same input; `source.script` is the script that ran it.
const RDIR = join(DIR, 'refusals'), rfiles = readdirSync(RDIR).filter(f => /^\d+\.\d+\.json$/.test(f)).sort();
for (const f of rfiles) {
  const file = JSON.parse(readFileSync(join(RDIR, f), 'utf8'));
  test(`refusals ${f}: the file names its statistic and every input`, () => {
    assert.equal(file.format, 'tally-reference-refusals/1'); assert.equal(file.statistic.id + '.json', f);
    for (const r of file.refusals) { assert.ok(r.id && r.method && r.source && r.source.version, r.id); assert.match(r.engine.module, /^engine\/.+\.mjs$/, r.id); assert.ok(Array.isArray(r.engine.args), r.id); }
  });
  for (const r of file.refusals) {
    test(`${file.statistic.id} ${r.id}: refused (${r.method})`, async () => {
      const mod = await import(pathToFileURL(join(ROOT, r.engine.module)).href);
      const api = r.engine.load ? await mod.load() : mod;
      assert.equal(typeof api[r.engine.fn], 'function', `${r.id}: ${r.engine.fn} is not a function of ${r.engine.module}`);
      let result;
      try { result = await api[r.engine.fn](...r.engine.args); } catch (e) {
        assert.ok(r.engine.throws, `${r.id}: threw but the entry gives no engine.throws: ${e.message}`);
        assert.match(e.message, new RegExp(r.engine.throws), r.id); return;
      }
      assert.ok(!r.engine.throws, `${r.id}: expected a throw matching ${r.engine.throws}, got a result`);
      assert.ok(result && (result.ok === false || result.computable === false), `${r.id}: not refused: ${JSON.stringify(result).slice(0, 300)}`);
    });
  }
}

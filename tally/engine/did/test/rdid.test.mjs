// R did 2.5.1 (CRAN; GPL: numbers only) against the engine, case by case (did-refs.json, made by did-refs.R):
// group-time effects and SEs, and the four aggregations with their SEs. Skipped if the file is absent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { did, close } from './ref.mjs';
const path = new URL('./did-refs.json', import.meta.url);
const refs = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
const TOL = 1e-6;
const arr = (v) => (Array.isArray(v) ? v : [v]);

test('R did cases', { skip: refs ? false : 'did-refs.json not made (R did not installed)' }, async (t) => {
  for (const c of refs.cases) {
    await t.test(c.id, () => {
      const data = { id: c.data.id, t: c.data.t, g: c.data.g, y: c.data.y };
      const xs = Object.keys(c.data).filter((k) => !['id', 't', 'g', 'y'].includes(k));
      // covariate list: only those the case's formula used are named in `use`
      if (c.use?.length) data.x = Object.fromEntries(c.use.map((k) => [k, c.data[k]]));
      const f = did.attGt(data, c.opts);
      assert.equal(f.ok, true, c.id + ': ' + f.message);
      const e = c.expect.cells;
      const eg = arr(e.g), et = arr(e.t), ea = arr(e.att), es = arr(e.se);
      const live = eg.map((_, i) => i).filter((i) => ea[i] !== null && es[i] !== null); // R lists the base cell of a universal base as 0 with no SE
      const bad = [];
      assert.equal(f.cells.length, live.length, `${c.id}: number of cells`);
      for (const i of live) {
        const cell = f.cells.find((x) => x.g === eg[i] && x.t === et[i]);
        if (!cell) { bad.push(`missing g${eg[i]} t${et[i]}`); continue; }
        if (!close(cell.att, ea[i], TOL, 1e-9)) bad.push(`att g${eg[i]} t${et[i]}: ${cell.att} vs ${ea[i]}`);
        if (!close(cell.se, es[i], TOL, 1e-9)) bad.push(`se g${eg[i]} t${et[i]}: ${cell.se} vs ${es[i]}`);
      }
      for (const type of ['simple', 'group', 'dynamic', 'calendar']) {
        const a = did.aggregate(f, type, { bootstrap: false, smallSample: false });
        const x = c.expect[type];
        if (!close(a.overall.att, x.overall[0], TOL, 1e-9)) bad.push(`${type} overall att ${a.overall.att} vs ${x.overall[0]}`);
        if (!close(a.overall.se, x.overall[1], TOL, 1e-9)) bad.push(`${type} overall se ${a.overall.se} vs ${x.overall[1]}`);
        if (type !== 'simple') {
          const ok = arr(x.se).map((v) => v !== null); // R lists the reference point of a universal base as 0 with no SE
          const keys = arr(x.key).filter((_, i) => ok[i]), at = arr(x.att).filter((_, i) => ok[i]), se = arr(x.se).filter((_, i) => ok[i]);
          assert.equal(a.items.length, keys.length, `${c.id} ${type}: number of items`);
          keys.forEach((k, i) => {
            const it = a.items.find((y) => y.key === k);
            if (!it) bad.push(`${type} missing ${k}`);
            else {
              if (!close(it.att, at[i], TOL, 1e-9)) bad.push(`${type} ${k} att ${it.att} vs ${at[i]}`);
              if (!close(it.se, se[i], TOL, 1e-9)) bad.push(`${type} ${k} se ${it.se} vs ${se[i]}`);
            }
          });
        }
      }
      assert.deepEqual(bad, []);
    });
  }
});

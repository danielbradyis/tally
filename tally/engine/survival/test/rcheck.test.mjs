// Survival engine against R 4.3.3, survival 3.5.8 for the outputs that had only the NumPy second route
// (NOTES.md "Not checked"): cox.zph with transform "km", "identity" (and "rank") per column and global,
// 1 and 3 coefficients; profile-likelihood limits and one-coefficient LR tests; Greenwood SE and
// survfit(conf.type = "log-log") limits at every time. Reference numbers: test/rcheck.json, made by
// test/rcheck.R (method for the profile in its header: refit with x_j * b as offset(), uniroot).
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('rcheck.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (label, got, want, rel, abs = 0) =>
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, R ${want} (rel ${rel})`);

// the fly infection example, as survival.test.mjs and rcheck.R read it
const FLY = '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv';
const fly = readFileSync(here(FLY), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))
  .map((c) => ({ experiment: +c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6] }))
  .filter((r) => !(r.hours <= 3 && r.dead === 1));
const mutOf = (r) => +(r.genotype === 'Rel[E20]'), infOf = (r) => +(r.treatment === 'P. rettgeri');
const infected = fly.filter(infOf);
const coxData = (rows, x) => ({ time: rows.map((r) => r.hours), event: rows.map((r) => r.dead), strata: rows.map((r) => r.experiment), cluster: rows.map((r) => r.vial), x });
// the synthetic two-group set made by rcheck.R from a fixed seed (NOTES-DATA.md); group 0 is rows 0 to 10
const syn = R.syn;
const fits = {
  'fly.infected': sv.cox(coxData(infected, { mut: infected.map(mutOf) })),
  'fly.interaction': sv.cox(coxData(fly, { mut: fly.map(mutOf), infected: fly.map(infOf), mutinf: fly.map((r) => mutOf(r) * infOf(r)) })),
  syn: sv.cox({ time: syn.time, event: syn.event, x: { x: syn.x } }),
};

test('R check: the fits are the ones R made (coefficients)', () => {
  for (const [id, f] of Object.entries(fits)) { assert.equal(f.ok, true); f.coefficients.forEach((b, j) => near(`${id} coef ${j}`, b, R.coef[id][j], 1e-9)); }
});
test('R cox.zph(transform = "km", "identity", "rank"): per column and global, 1 and 3 coefficients', () => {
  for (const [id, f] of Object.entries(fits)) for (const tr of ['km', 'identity', 'rank']) {
    const z = sv.zph(f, { transform: tr }), r = R.zph[id][tr];
    near(`${id} ${tr} global`, z.global.statistic, r.GLOBAL, 1e-11); assert.equal(z.global.df, f.names.length);
    for (const row of z.table) near(`${id} ${tr} ${row.name}`, row.statistic, r[row.name], 1e-11);
  }
  // cox.zph ignores the cluster (robust) variance: the same numbers with and without it
  for (const tr of ['km', 'identity', 'rank']) assert.deepEqual(R.zphNoCluster['fly.infected'][tr], R.zph['fly.infected'][tr]);
});
test('R profile likelihood (offset refits, uniroot): limits and one-coefficient LR tests', () => {
  for (const [id, f] of Object.entries(fits)) for (const p of sv.profile(f)) {
    const r = R.profile[id][p.name];
    near(`${id} ${p.name} lower`, p.lower, r.lower, 1e-9, 1e-10); near(`${id} ${p.name} upper`, p.upper, r.upper, 1e-9, 1e-10);
    near(`${id} ${p.name} LR`, p.lr.statistic, r.lr, 1e-11);
  }
});
test('R survfit(conf.type = "log-log"): S(t), Greenwood SE of S, log(-log) limits at every time', () => {
  const w = infected.filter((r) => !mutOf(r));
  const sets = { 'fly.w1118.infected': [w.map((r) => r.hours), w.map((r) => r.dead)],
    'syn.group0': [syn.time.slice(0, 11), syn.event.slice(0, 11)], 'syn.group1': [syn.time.slice(11), syn.event.slice(11)] };
  for (const [id, [time, event]] of Object.entries(sets)) {
    const g = sv.km({ time, event }).groups[0], r = R.km[id];
    assert.deepEqual(g.time, r.time, id);
    for (const [mine, theirs] of [['survival', 'survival'], ['se', 'seS'], ['lower', 'loglogLower'], ['upper', 'loglogUpper']])
      g[mine].forEach((v, i) => {
        if (r[theirs][i] === null) assert.ok(Number.isNaN(v), `${id} ${mine}[${i}]: R gives NA, got ${v}`);
        else near(`${id} ${mine}[${i}]`, v, r[theirs][i], 1e-13, 1e-15);
      });
  }
});

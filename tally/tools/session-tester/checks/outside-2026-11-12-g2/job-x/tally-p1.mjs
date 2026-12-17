// Job X (12 November 2026): P1 of the walked files at 20,000 studies on three seed sets. node tally-p1.mjs <tag> (contexts from walk.mjs with FILES=/tmp/claude-0/files)
import { load } from '/home/user/Oscail/tally/tools/session-tester/test/load.mjs';
import { readFileSync } from 'node:fs';
const { PW } = load(); const N = +process.env.N || 20000;
for (const t of process.argv.slice(2)) {
  const c = JSON.parse(readFileSync(`/tmp/claude-0/files/context-${t}.json`, 'utf8'));
  const pp = (() => { const ch = c.choice, sp = c.sim.spec; if (!ch.family) return { choice: ch, spec: sp };
    const mains = ch.family.items.filter(it => it.role === 'main'), base = Object.assign({}, sp, { outcomes: undefined, rOut: undefined });
    if (mains.length < 2) { const one = Object.assign({}, ch); delete one.family; return { choice: one, spec: base }; } throw new Error('family'); })();
  const pl = PW.plan({ spec: pp.spec, sides: c.sides, choice: pp.choice, f2: c.sim.f2, illustrative: c.numbers.illustrative, analysisOk: c.analysis.ok, icc: c.sim.icc, rho: c.sim.rho, better: c.sim.better, sexMore: c.sim.sexMore, sdPlan: c.sim.sdPlan, fewer: c.sim.fewer });
  const m = pl.points.find(p => p.key === 'main');
  const row = [t];
  for (const base of [pl.base, PW.baseSeed(1), PW.baseSeed(777)]) {
    const first = PW.share(m.spec, c.sides, m.choice || pp.choice, c.sim.f2, 1000, base);
    const r = PW.share(m.spec, c.sides, m.choice || pp.choice, c.sim.f2, N, base);
    row.push(`base ${base}: first 1000 ${(100 * first.power).toFixed(1)}, ${N} ${(100 * r.power).toFixed(2)} (SE ${(100 * r.se).toFixed(2)})`);
  }
  console.log(row.join(' | '));
}
